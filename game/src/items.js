// Items: the comeback engine. Odds are weighted by race position — the
// leader draws defence, the tail draws the golden lantern — and every item
// is a night-market object: steam buns for boost, a homing paper kite, a
// string of firecrackers, spilled sesame oil, a paper-umbrella shield.

import { clamp, pickWeighted, wrapAngle } from './util.js';

export const ITEMS = {
  steam: { name: 'Steam Bun Boost', short: 'BOOST', color: '#ffd166', blurb: 'A hot bun, a sudden rush.' },
  triple: { name: 'Triple Steam Buns', short: 'BOOST x3', color: '#ffb703', blurb: 'Three rushes, saved for later.' },
  kite: { name: 'Homing Paper Kite', short: 'KITE', color: '#ef476f', blurb: 'It finds the kart ahead of you.' },
  crackers: { name: 'Firecracker String', short: 'CRACKERS', color: '#f4842c', blurb: 'Drop it. Someone will light it.' },
  oil: { name: 'Sesame Oil Slick', short: 'OIL', color: '#8ecae6', blurb: 'Slippery. Exactly once.' },
  umbrella: { name: 'Paper Umbrella', short: 'SHIELD', color: '#90e0a8', blurb: 'Blocks one hit, rain or kite.' },
  golden: { name: 'Golden Lantern', short: 'GOLDEN', color: '#ffe45e', blurb: 'Untouchable, and everyone knows it.' },
};

const ORDER = ['steam', 'triple', 'kite', 'crackers', 'oil', 'umbrella', 'golden'];

// Weights per position 1..8. Leaders defend; last place gets a real chance.
const ODDS = [
  [16, 0, 2, 26, 30, 24, 0],
  [24, 2, 12, 20, 20, 20, 0],
  [26, 6, 20, 14, 14, 18, 1],
  [24, 10, 24, 10, 10, 16, 3],
  [20, 14, 26, 8, 8, 14, 6],
  [16, 16, 24, 6, 6, 12, 12],
  [12, 16, 20, 4, 4, 10, 22],
  [8, 14, 16, 2, 2, 8, 32],
];

export function rollItem(rng, position) {
  const row = ODDS[clamp(position - 1, 0, 7)];
  return ORDER[pickWeighted(rng, row)];
}

// Using an item mutates the race: projectiles and hazards are pushed onto
// the shared arrays the main loop updates and the renderer draws.
export function useItem(race, kart, events) {
  if (!kart.item || kart.rouletteTime > 0 || kart.spinTime > 0) return false;
  const kind = kart.item;
  if (kind === 'triple') {
    kart.itemCount -= 1;
    if (kart.itemCount <= 0) kart.item = null;
    kart.startBoost(0.85, 1.05);
  } else {
    kart.item = null;
    if (kind === 'steam') kart.startBoost(0.9, 1.05);
    else if (kind === 'umbrella') kart.shield = true;
    else if (kind === 'golden') kart.goldenTime = 6;
    else if (kind === 'kite') {
      const target = kartAhead(race, kart);
      race.projectiles.push({
        kind: 'kite', x: kart.x + Math.cos(kart.heading) * 34, y: kart.y + Math.sin(kart.heading) * 34,
        heading: kart.heading, speed: 470, life: 5, owner: kart, target, wobble: 0,
      });
    } else if (kind === 'crackers' || kind === 'oil') {
      race.hazards.push({
        kind, x: kart.x - Math.cos(kart.heading) * 40, y: kart.y - Math.sin(kart.heading) * 40,
        owner: kart, armTime: kind === 'crackers' ? 0.55 : 0.25, life: kind === 'oil' ? 26 : 40, born: race.time,
      });
    }
  }
  events.push({ type: 'itemUse', kart, kind });
  return true;
}

export function kartAhead(race, kart) {
  let best = null;
  let bestGap = Infinity;
  for (const other of race.karts) {
    if (other === kart || other.finished) continue;
    const gap = other.progress - kart.progress;
    if (gap > 0 && gap < bestGap) {
      bestGap = gap;
      best = other;
    }
  }
  return best;
}

export function updateProjectiles(race, dt, events) {
  for (const p of race.projectiles) {
    p.life -= dt;
    p.wobble += dt * 9;
    if (p.target && !p.target.finished) {
      const want = Math.atan2(p.target.y - p.y, p.target.x - p.x);
      const turn = clamp(wrapAngle(want - p.heading), -2.9 * dt, 2.9 * dt);
      p.heading += turn;
    }
    p.speed = Math.min(p.speed + 420 * dt, 690);
    p.x += Math.cos(p.heading) * p.speed * dt;
    p.y += Math.sin(p.heading) * p.speed * dt;
    race.particles.push({
      x: p.x, y: p.y, vx: -Math.cos(p.heading) * 40, vy: -Math.sin(p.heading) * 40,
      life: 0.4, maxLife: 0.4, r: 5, color: 'rgba(255,150,170,0.55)', drag: 2,
    });
    for (const kart of race.karts) {
      if (kart === p.owner || kart.finished) continue;
      const d2 = (kart.x - p.x) ** 2 + (kart.y - p.y) ** 2;
      if (d2 < 34 * 34) {
        const result = kart.takeHit(p.owner);
        events.push({ type: result === 'spin' ? 'hit' : 'blocked', kart, by: p.owner, how: 'kite', x: p.x, y: p.y });
        p.life = 0;
        break;
      }
    }
  }
  race.projectiles = race.projectiles.filter((p) => p.life > 0);
}

export function updateHazards(race, dt, events) {
  for (const h of race.hazards) {
    h.life -= dt;
    h.armTime = Math.max(0, h.armTime - dt);
    if (h.armTime > 0) continue;
    for (const kart of race.karts) {
      if (kart.finished) continue;
      if (kart === h.owner && race.time - h.born < 1.1) continue;
      const radius = h.kind === 'crackers' ? 46 : 30;
      const d2 = (kart.x - h.x) ** 2 + (kart.y - h.y) ** 2;
      if (d2 < radius * radius) {
        const result = kart.takeHit(h.owner);
        if (result !== 'immune') {
          events.push({ type: result === 'spin' ? 'hit' : 'blocked', kart, by: h.owner, how: h.kind, x: h.x, y: h.y });
          h.life = 0;
        } else if (h.kind === 'crackers') {
          events.push({ type: 'explode', x: h.x, y: h.y });
          h.life = 0;
        }
        break;
      }
    }
  }
  race.hazards = race.hazards.filter((h) => h.life > 0);
}

// Item boxes: drive through to start the roulette; the box returns in 4s.
export function updateItemBoxes(race, dt, events) {
  for (const box of race.itemBoxes) {
    if (!box.active) {
      box.respawn -= dt;
      if (box.respawn <= 0) box.active = true;
      continue;
    }
    for (const kart of race.karts) {
      if (kart.finished || kart.item || kart.rouletteTime > 0) continue;
      const d2 = (kart.x - box.x) ** 2 + (kart.y - box.y) ** 2;
      if (d2 < 40 * 40) {
        box.active = false;
        box.respawn = 4;
        kart.rouletteTime = kart.isPlayer ? 0.9 : 0.55;
        kart.pendingItem = rollItem(race.rng, kart.position);
        events.push({ type: 'pickup', kart, x: box.x, y: box.y });
        break;
      }
    }
  }
  for (const kart of race.karts) {
    if (kart.pendingItem && kart.rouletteTime <= 0) {
      kart.item = kart.pendingItem;
      kart.itemCount = kart.item === 'triple' ? 3 : 1;
      kart.pendingItem = null;
      events.push({ type: 'itemReady', kart, kind: kart.item });
    }
  }
}

// Boost pads: a chevron of lanterns on the tarmac that shoves you forward.
export function updateBoostPads(race, dt, events) {
  for (const kart of race.karts) {
    if (kart.finished || kart.spinTime > 0) continue;
    kart.padCooldown = Math.max(0, (kart.padCooldown || 0) - dt);
    if (kart.padCooldown > 0) continue;
    for (const pad of race.boostPads) {
      const d2 = (kart.x - pad.x) ** 2 + (kart.y - pad.y) ** 2;
      if (d2 < 46 * 46) {
        kart.startBoost(0.75, 1);
        kart.padCooldown = 1.2;
        events.push({ type: 'pad', kart, x: pad.x, y: pad.y });
        break;
      }
    }
  }
}
