// Lantern Drift — game boot and race direction. Owns the state machine
// (title parade, countdown, race, pause, finish, results), the camera,
// particles, lap/position bookkeeping and turning physics events into
// sound and spectacle. The driving itself lives in kart.js / ai.js /
// items.js; painting lives in render.js / hud.js.

import { clamp, lerp, makeRng, wrapAngle } from './util.js';
import { SAMPLES, WORLD, gridSlot, makeBoostPads, makeItemBoxes, nearestSample, pointAt } from './track.js';
import { Kart } from './kart.js';
import { DIFFICULTIES, DriverBrain } from './ai.js';
import { updateBoostPads, updateHazards, updateItemBoxes, updateProjectiles, useItem } from './items.js';
import { buildStaticLayer, renderWorld } from './render.js';
import { Hud, PLAYER_COLORS } from './hud.js';
import { Input } from './input.js';
import { SoundEngine } from './audio.js';

const VIEW_W = 1280;
const VIEW_H = 720;
const GRID_ORDER = [4, 1, 6, 2, 0, 3, 7, 5]; // roster indices, pole to tail

const canvas = document.getElementById('game');
canvas.width = VIEW_W;
canvas.height = VIEW_H;
const ctx = canvas.getContext('2d');
const statusEl = document.getElementById('status');

function fitCanvas() {
  const scale = Math.min(window.innerWidth / VIEW_W, window.innerHeight / VIEW_H);
  canvas.style.width = Math.floor(VIEW_W * scale) + 'px';
  canvas.style.height = Math.floor(VIEW_H * scale) + 'px';
}
window.addEventListener('resize', fitCanvas);
fitCanvas();

const game = {
  state: 'title',
  settings: { difficulty: 'spicy', laps: 3, colorIndex: 0 },
  input: new Input(canvas),
  hud: new Hud(),
  sound: new SoundEngine(),
  race: null,
  cam: { x: 0, y: 0, w: VIEW_W, h: VIEW_H },
  shake: 0,
  banner: null,
  countdown: 0,
  countdownBeep: 4,
  revPressAt: -99,
  finishTimer: 0,
  time: 0,
  seed: 20261223,
  raceCounter: 0,
  frozen: false,
};

// Screenshot poses (?shot=race|grid|items|results&seed=n) simulate a real
// race deterministically, then freeze on a representative frame. The same
// code path plays the game; nothing is composited.
const params = new URLSearchParams(window.location.search);
const shotPose = params.get('shot');
if (params.get('seed')) game.seed = Number(params.get('seed')) || game.seed;

const boostPads = makeBoostPads();
const staticLayer = buildStaticLayer(boostPads);

function createRace({ demo = false } = {}) {
  const difficulty = DIFFICULTIES[game.settings.difficulty];
  const karts = [];
  const brains = new Map();
  GRID_ORDER.forEach((rosterIndex, slot) => {
    const isPlayer = rosterIndex === 0;
    const kart = new Kart(rosterIndex, isPlayer);
    if (isPlayer) {
      const c = PLAYER_COLORS[game.settings.colorIndex];
      kart.color = c.color;
      kart.dark = c.dark;
    }
    const spot = gridSlot(slot);
    kart.placeAt(spot.x, spot.y, spot.angle, spot.index);
    kart.position = slot + 1;
    kart.startDelay = isPlayer ? 0 : 0.06 + ((slot * 37) % 10) * 0.034;
    karts.push(kart);
    if (!isPlayer || demo) brains.set(kart, new DriverBrain(kart, difficulty));
  });
  const race = {
    karts,
    brains,
    player: karts.find((k) => k.isPlayer),
    itemBoxes: makeItemBoxes(),
    boostPads,
    projectiles: [],
    hazards: [],
    particles: [],
    time: 0,
    laps: game.settings.laps,
    rng: makeRng(game.seed * 7919 + game.raceCounter++ * 104729),
    staticLayer,
    showNames: true,
    demo,
  };
  game.race = race;
  return race;
}

function showBanner(text, sub = '', seconds = 2.4) {
  game.banner = { text, sub, until: game.time + seconds, born: game.time };
}

function announce(text) {
  if (statusEl) statusEl.textContent = text;
}

// ---- Particles ------------------------------------------------------------
function spawnParticles(race, x, y, count, opts) {
  for (let i = 0; i < count; i++) {
    const a = Math.random() * Math.PI * 2;
    const sp = (opts.speed || 60) * (0.3 + Math.random() * 0.7);
    race.particles.push({
      x, y,
      vx: Math.cos(a) * sp + (opts.vx || 0),
      vy: Math.sin(a) * sp + (opts.vy || 0),
      life: opts.life || 0.6,
      maxLife: opts.life || 0.6,
      r: opts.r || 5,
      color: opts.color,
      drag: opts.drag ?? 2.4,
      grow: opts.grow || false,
      alpha: opts.alpha ?? 0.8,
    });
  }
}

function updateParticles(race, dt) {
  for (const p of race.particles) {
    p.life -= dt;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    const drag = Math.exp(-(p.drag || 2) * dt);
    p.vx *= drag;
    p.vy *= drag;
  }
  race.particles = race.particles.filter((p) => p.life > 0);
}

function kartTrailParticles(race, kart, dt) {
  const backX = kart.x - Math.cos(kart.heading) * 26;
  const backY = kart.y - Math.sin(kart.heading) * 26;
  if (kart.drifting && kart.speed > 160 && Math.random() < dt * 55) {
    spawnParticles(race, backX, backY, 2, {
      color: kart.driftTier === 2 ? 'rgba(255,170,80,0.75)' : 'rgba(220,228,255,0.6)',
      speed: 34, life: 0.55, r: 6, grow: true, alpha: 0.55,
      vx: -kart.vx * 0.14, vy: -kart.vy * 0.14,
    });
  }
  if ((kart.boostTime > 0 || kart.goldenTime > 0) && Math.random() < dt * 70) {
    spawnParticles(race, backX, backY, 2, {
      color: kart.goldenTime > 0 ? 'rgba(255,228,94,0.9)' : 'rgba(120,215,255,0.85)',
      speed: 26, life: 0.34, r: 4.4, alpha: 0.85,
      vx: -kart.vx * 0.3, vy: -kart.vy * 0.3,
    });
  }
  if (kart.surface === 'off' && kart.speed > 120 && Math.random() < dt * 40) {
    spawnParticles(race, kart.x, kart.y + 8, 2, {
      color: 'rgba(150,170,120,0.55)', speed: 52, life: 0.6, r: 6, grow: true, alpha: 0.5,
    });
  }
  if (kart.goldenTime > 0 && Math.random() < dt * 26) {
    spawnParticles(race, kart.x, kart.y - 14, 1, {
      color: 'rgba(255,240,160,0.95)', speed: 18, life: 0.7, r: 3.4, alpha: 0.95, vy: -26,
    });
  }
}

// ---- Events from physics/items -> sound, particles, banners ---------------
function handleEvents(race, events) {
  for (const e of events) {
    const mine = e.kart && e.kart.isPlayer;
    switch (e.type) {
      case 'driftBoost':
        if (mine) game.sound.boost();
        spawnParticles(race, e.kart.x, e.kart.y, 10, { color: 'rgba(140,220,255,0.8)', speed: 90, life: 0.4, r: 4 });
        break;
      case 'pad':
        if (mine) game.sound.boost();
        break;
      case 'pickup':
        if (mine) game.sound.pickup();
        spawnParticles(race, e.x, e.y, 12, { color: 'rgba(255,209,102,0.9)', speed: 110, life: 0.5, r: 4 });
        break;
      case 'itemReady':
        if (mine) game.sound.itemReady();
        break;
      case 'itemUse':
        if (e.kind === 'golden') {
          if (mine) {
            game.sound.golden();
            showBanner('GOLDEN LANTERN!', 'Untouchable — go take the lead', 1.8);
          }
          spawnParticles(race, e.kart.x, e.kart.y, 26, { color: 'rgba(255,228,94,0.95)', speed: 150, life: 0.8, r: 4.6 });
        } else if (e.kind === 'steam' || e.kind === 'triple') {
          if (mine) game.sound.boost();
        } else if (e.kind === 'kite' && mine) {
          game.sound.tone(990, 0.3, 0.14, 'triangle', 1560);
        }
        break;
      case 'hit': {
        spawnParticles(race, e.kart.x, e.kart.y, 22, {
          color: e.how === 'crackers' ? 'rgba(255,150,60,0.95)' : 'rgba(255,230,150,0.9)',
          speed: 190, life: 0.65, r: 5,
        });
        if (e.how === 'crackers') game.sound.explode();
        else if (mine || (e.by && e.by.isPlayer)) game.sound.hit();
        if (mine) {
          game.shake = Math.max(game.shake, 13);
          showBanner('SPUN OUT!', e.by ? `${e.by.name} got you` : '', 1.4);
        } else if (e.by && e.by.isPlayer) {
          showBanner('DIRECT HIT!', `${e.kart.name} spins`, 1.4);
        }
        break;
      }
      case 'blocked':
        if (mine) {
          game.sound.blocked();
          showBanner('BLOCKED!', 'The paper umbrella earns its keep', 1.4);
        }
        spawnParticles(race, e.kart.x, e.kart.y, 14, { color: 'rgba(144,224,168,0.9)', speed: 120, life: 0.5, r: 4 });
        break;
      case 'explode':
        game.sound.explode();
        spawnParticles(race, e.x, e.y, 26, { color: 'rgba(255,150,60,0.95)', speed: 230, life: 0.7, r: 5.4 });
        break;
      case 'bump':
        if (mine || (e.other && e.other.isPlayer)) game.sound.bump();
        break;
      default:
        break;
    }
  }
}

// ---- Race bookkeeping -----------------------------------------------------
function updatePositions(race) {
  const order = [...race.karts].sort((a, b) => {
    if (a.finished && b.finished) return a.finishTime - b.finishTime;
    if (a.finished) return -1;
    if (b.finished) return 1;
    return b.progress - a.progress;
  });
  order.forEach((kart, i) => {
    kart.position = i + 1;
  });
  return order;
}

function updateLaps(race, events) {
  for (const kart of race.karts) {
    if (kart.finished) continue;
    const lapNow = Math.floor(kart.progress / SAMPLES) + 1;
    if (lapNow > kart.lap && kart.progress > 0) {
      const lapTime = race.time - kart.lapStart;
      if (kart.lap >= 1 && lapTime > 4) {
        kart.lapTimes.push(lapTime);
        kart.bestLap = Math.min(kart.bestLap, lapTime);
      }
      kart.lapStart = race.time;
      kart.lap = lapNow;
      if (kart.isPlayer && !race.demo) {
        if (lapNow === race.laps && race.laps > 1) {
          showBanner('FINAL LAP!', 'The lanterns are watching', 2.2);
          game.sound.lap(true);
        } else if (lapNow <= race.laps) {
          showBanner('LAP ' + lapNow, lapTime > 4 ? 'last lap ' + lapTime.toFixed(2) + 's' : '', 1.7);
          game.sound.lap(false);
        }
      }
    }
    if (kart.progress >= race.laps * SAMPLES) {
      kart.finished = true;
      kart.finishTime = race.time;
      events.push({ type: 'finished', kart });
      if (kart.isPlayer && !race.demo) {
        game.state = 'finish';
        game.finishTimer = 0;
        game.sound.finish();
        const pos = kart.position;
        showBanner(pos === 1 ? 'YOU WIN! 🏮' : 'FINISH!', '', 3);
        announce('You finished the race.');
      }
    }
  }
}

function stepRace(race, dt, playerInput) {
  const events = [];
  race.time += dt;
  for (const kart of race.karts) {
    let input;
    if (kart.isPlayer && playerInput) input = playerInput;
    else if (race.time < kart.startDelay) input = { throttle: 0, steer: 0, drift: false };
    else input = race.brains.get(kart).think(race, dt, events);
    kart.step(dt, input, events);
    kartTrailParticles(race, kart, dt);
  }
  for (let i = 0; i < race.karts.length; i++) {
    for (let j = i + 1; j < race.karts.length; j++) {
      race.karts[i].collideWith(race.karts[j], events);
    }
  }
  updateItemBoxes(race, dt, events);
  updateBoostPads(race, dt, events);
  updateProjectiles(race, dt, events);
  updateHazards(race, dt, events);
  updateParticles(race, dt);
  updatePositions(race);
  updateLaps(race, events);
  handleEvents(race, events);
  return events;
}

// ---- Camera ---------------------------------------------------------------
function updateCamera(dt, focus, viewW) {
  const cam = game.cam;
  const targetW = viewW;
  cam.w = lerp(cam.w, targetW, Math.min(1, dt * 2.4));
  cam.h = cam.w * (VIEW_H / VIEW_W);
  const lookX = focus.x + (focus.vx || 0) * 0.32;
  const lookY = focus.y + (focus.vy || 0) * 0.32;
  const tx = clamp(lookX - cam.w / 2, -60, WORLD.w - cam.w + 60);
  const ty = clamp(lookY - cam.h / 2, -60, WORLD.h - cam.h + 60);
  const k = Math.min(1, dt * 5.2);
  cam.x = lerp(cam.x, tx, k);
  cam.y = lerp(cam.y, ty, k);
  game.shake = Math.max(0, game.shake - dt * 42);
}

// ---- Flow -----------------------------------------------------------------
function startRace() {
  createRace();
  game.state = 'countdown';
  game.countdown = 3.6;
  game.countdownBeep = 4;
  game.revPressAt = -99;
  game.banner = null;
  const p = game.race.player;
  game.cam.x = p.x - game.cam.w / 2;
  game.cam.y = p.y - game.cam.h / 2;
  game.sound.unlock();
  game.sound.startMusic();
  announce('Race starting. Three laps of the Paper Lantern Grand Prix.');
}

function toTitle() {
  createRace({ demo: true });
  game.state = 'title';
  game.sound.stopMusic();
}

function respawnPlayer() {
  const race = game.race;
  const p = race.player;
  const near = nearestSample(p.x, p.y);
  const spot = pointAt(near.index, 0);
  p.x = spot.x;
  p.y = spot.y;
  p.heading = spot.angle;
  p.vx = 0;
  p.vy = 0;
  p.sampleIndex = near.index;
  p.spinTime = 0;
  p.immuneTime = Math.max(p.immuneTime, 1);
  spawnParticles(race, p.x, p.y, 16, { color: 'rgba(255,240,200,0.85)', speed: 100, life: 0.5, r: 4 });
}

function handleButton(id) {
  game.sound.unlock();
  game.sound.click();
  if (id.startsWith('diff:')) game.settings.difficulty = id.slice(5);
  else if (id.startsWith('laps:')) game.settings.laps = Number(id.slice(5));
  else if (id.startsWith('color:')) {
    game.settings.colorIndex = Number(id.slice(6));
    if (game.race) {
      const c = PLAYER_COLORS[game.settings.colorIndex];
      game.race.player.color = c.color;
      game.race.player.dark = c.dark;
    }
  } else if (id === 'start' || id === 'restart' || id === 'rematch') startRace();
  else if (id === 'resume') game.state = 'race';
  else if (id === 'menu') toTitle();
  else if (id === 'item' && game.state === 'race') {
    const events = [];
    useItem(game.race, game.race.player, events);
    handleEvents(game.race, events);
  }
}

// ---- Main loop ------------------------------------------------------------
let lastNow = performance.now();

function frame(now) {
  requestAnimationFrame(frame);
  if (game.frozen) {
    draw();
    return;
  }
  const dt = clamp((now - lastNow) / 1000, 0, 1 / 30);
  lastNow = now;
  game.time += dt;
  const input = game.input;
  const race = game.race;

  if (input.wasPressed('m')) {
    game.sound.unlock();
    const muted = game.sound.toggleMute();
    showBanner(muted ? 'MUTED' : 'SOUND ON', '', 1);
  }
  if (input.mouse.clicked || input.pressed.size > 0) game.sound.unlock();

  // Button clicks use last frame's registry.
  if (input.mouse.clicked) {
    const hit = game.hud.buttons.find((b) =>
      input.mouse.x >= b.x && input.mouse.x <= b.x + b.w && input.mouse.y >= b.y && input.mouse.y <= b.y + b.h);
    if (hit) handleButton(hit.id);
  }

  if (game.state === 'title') {
    if (race.time > 150 || race.karts.every((k) => k.finished)) createRace({ demo: true });
    stepRace(game.race, dt, null);
    const leader = [...game.race.karts].sort((a, b) => b.progress - a.progress)[0];
    updateCamera(dt, leader, 1560);
    if (input.wasPressed('enter', ' ')) startRace();
  } else if (game.state === 'countdown') {
    const before = game.countdown;
    game.countdown -= dt;
    if (input.down('w', 'arrowup') && game.revPressAt < -50) {
      game.revPressAt = game.countdown;
    }
    if (!input.down('w', 'arrowup')) game.revPressAt = -99;
    const beepAt = Math.ceil(game.countdown);
    if (beepAt !== game.countdownBeep && beepAt >= 0 && beepAt <= 3) {
      game.countdownBeep = beepAt;
      game.sound.countdown(beepAt === 0);
    }
    // Karts idle on the grid, lanterns swaying, engines revving.
    for (const kart of race.karts) kart.steerVisual *= 0.9;
    updateParticles(race, dt);
    updateCamera(dt, race.player, 1180);
    if (before > 0 && game.countdown <= 0) {
      game.state = 'race';
      race.time = 0;
      for (const kart of race.karts) kart.lapStart = 0;
      // Rocket start: a fresh press just before GO beats a held pedal.
      const press = game.revPressAt;
      if (input.down('w', 'arrowup')) {
        if (press >= 0 && press < 0.55) {
          race.player.startBoost(1.15, 1.12);
          showBanner('ROCKET START!', '', 1.5);
        } else {
          race.player.startBoost(0.45, 0.95);
        }
        game.sound.boost();
      }
      announce('Go!');
    }
  } else if (game.state === 'race' || game.state === 'finish') {
    if (input.wasPressed('p', 'escape') && game.state === 'race') game.state = 'pause';
    else {
      const p = race.player;
      // Pointer steering: angle from kart (screen) to the mouse.
      const scale = VIEW_W / game.cam.w;
      const sx = (p.x - game.cam.x) * scale;
      const sy = (p.y - game.cam.y) * scale;
      const pointerAngle = wrapAngle(Math.atan2(input.mouse.y - sy, input.mouse.x - sx) - p.heading);
      if (game.state === 'finish' && !race.brains.has(p)) {
        race.brains.set(p, new DriverBrain(p, DIFFICULTIES[game.settings.difficulty]));
      }
      const playerInput = game.state === 'finish'
        ? race.brains.get(p).think(race, dt, [])
        : input.driveInput(pointerAngle);
      if (input.wasPressed(' ', 'e', 'j') && game.state === 'race') {
        const events = [];
        useItem(race, p, events);
        handleEvents(race, events);
      }
      if (input.wasPressed('r') && game.state === 'race') respawnPlayer();
      const sub = 2;
      for (let i = 0; i < sub; i++) stepRace(race, dt / sub, playerInput);
      const viewW = 1240 + clamp(p.speed / 560, 0, 1) * 190;
      updateCamera(dt, p, viewW);
      if (game.state === 'finish') {
        game.finishTimer += dt;
        const allDone = race.karts.every((k) => k.finished);
        if (allDone || game.finishTimer > 14) {
          game.state = 'results';
          game.sound.stopMusic();
          announce('Race over. Results are on screen.');
        }
      }
    }
  } else if (game.state === 'pause') {
    if (input.wasPressed('p', 'escape')) game.state = 'race';
  } else if (game.state === 'results') {
    updateParticles(race, dt);
    if (input.wasPressed('enter', ' ')) startRace();
  }

  // Engine + drift audio follows the player.
  const p = race.player;
  game.sound.updateEngine(
    clamp(Math.abs(p.forwardSpeed) / 560, 0, 1),
    p.drifting,
    game.state === 'race' || game.state === 'countdown' || game.state === 'finish',
  );

  draw();
  input.endFrame();
}

function draw() {
  const race = game.race;
  const cam = game.cam;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.fillStyle = '#0d1128';
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  const scale = VIEW_W / cam.w;
  const shakeX = game.shake ? (Math.random() - 0.5) * game.shake : 0;
  const shakeY = game.shake ? (Math.random() - 0.5) * game.shake : 0;
  ctx.setTransform(scale, 0, 0, scale, -cam.x * scale + shakeX, -cam.y * scale + shakeY);
  renderWorld(ctx, race, cam, game.time);
  ctx.setTransform(1, 0, 0, 1, 0, 0);

  game.hud.beginFrame();
  if (game.state === 'title') {
    game.hud.drawTitle(ctx, VIEW_W, VIEW_H, game, game.time);
  } else if (game.state === 'results') {
    game.hud.drawResults(ctx, VIEW_W, VIEW_H, game, game.time);
  } else {
    game.hud.drawHud(ctx, VIEW_W, VIEW_H, game, game.time);
    if (game.state === 'countdown') {
      game.hud.drawCountdown(ctx, VIEW_W, VIEW_H, game.countdown, game.input.down('w', 'arrowup'));
    }
    if (p_wrongWay()) {
      game.hud.drawBanner(ctx, VIEW_W, 'WRONG WAY!', 'Turn around — press R if stuck', 1);
    } else if (game.banner && game.time < game.banner.until) {
      const age = game.time - game.banner.born;
      const alpha = Math.min(1, age * 6, (game.banner.until - game.time) * 2.4);
      game.hud.drawBanner(ctx, VIEW_W, game.banner.text, game.banner.sub, alpha);
    }
    if (game.state === 'pause') game.hud.drawPause(ctx, VIEW_W, VIEW_H, game);
  }
}

function p_wrongWay() {
  return game.state === 'race' && game.race.player.wrongWay;
}

// ---- Screenshot poses -----------------------------------------------------
function simulate(seconds, until = null) {
  const dt = 1 / 60;
  let elapsed = 0;
  while (elapsed < seconds) {
    stepRace(game.race, dt, null);
    elapsed += dt;
    if (until && until(game.race)) break;
  }
}

function snapCamera(focus, viewW) {
  game.cam.w = viewW;
  game.cam.h = viewW * (VIEW_H / VIEW_W);
  game.cam.x = clamp(focus.x - game.cam.w / 2, -60, WORLD.w - game.cam.w + 60);
  game.cam.y = clamp(focus.y - game.cam.h / 2, -60, WORLD.h - game.cam.h + 60);
}

function setupShotPose(pose) {
  game.time = 10;
  if (pose === 'grid') {
    createRace();
    game.state = 'countdown';
    game.countdown = 2.3;
    const mid = game.race.karts.reduce((a, k) => ({ x: a.x + k.x / 8, y: a.y + k.y / 8 }), { x: 0, y: 0 });
    snapCamera(mid, 1260);
  } else if (pose === 'race' || pose === 'items') {
    createRace({ demo: true });
    simulate(110, (race) => race.player.lap >= 3 && race.time > 30);
    const race = game.race;
    const p = race.player;
    game.state = 'race';
    if (pose === 'race') {
      if (!p.item) p.item = 'kite';
      showBanner('FINAL LAP!', '', 99);
      game.banner.born -= 1; // fully faded in for the still frame
    } else {
      p.goldenTime = 5;
      p.item = 'triple';
      p.itemCount = 3;
      const ahead = [...race.karts].filter((k) => k !== p).sort((a, b) => b.progress - a.progress)[0];
      ahead.shield = true;
      race.projectiles.push({
        kind: 'kite', x: p.x + Math.cos(p.heading) * 130, y: p.y + Math.sin(p.heading) * 130,
        heading: p.heading, speed: 620, life: 4, owner: p, target: ahead, wobble: 2,
      });
      race.hazards.push(
        { kind: 'crackers', x: p.x - Math.cos(p.heading) * 95, y: p.y - Math.sin(p.heading) * 95, owner: p, armTime: 0, life: 30, born: 0 },
        { kind: 'oil', x: p.x - Math.sin(p.heading) * 85, y: p.y + Math.cos(p.heading) * 85, owner: ahead, armTime: 0, life: 30, born: 0 },
      );
      showBanner('GOLDEN LANTERN!', '', 99);
      game.banner.born -= 1;
    }
    snapCamera(p, 1340);
  } else if (pose === 'results') {
    createRace({ demo: true });
    simulate(260, (race) => race.karts.every((k) => k.finished));
    game.state = 'results';
    snapCamera(game.race.player, 1340);
  } else if (pose === 'title') {
    createRace({ demo: true });
    simulate(9);
    game.state = 'title';
    const leader = [...game.race.karts].sort((a, b) => b.progress - a.progress)[0];
    snapCamera(leader, 1560);
  } else {
    return false;
  }
  game.frozen = true;
  draw();
  window.__shotReady = true;
  return true;
}

if (!shotPose || !setupShotPose(shotPose)) {
  createRace({ demo: true });
  game.cam.x = game.race.player.x - game.cam.w / 2;
  game.cam.y = game.race.player.y - game.cam.h / 2;
}
requestAnimationFrame(frame);

// A small handle for automated checks: simulate a full autopilot race and
// report that everyone finishes, without touching the visible game.
window.__lanternDrift = { game, createRace, stepRace, startRace };
