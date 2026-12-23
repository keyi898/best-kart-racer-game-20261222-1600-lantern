// Screens and HUD: title with difficulty / laps / kart-colour choices, the
// race HUD (position tower, lap and timing, minimap, item slot, drift
// charge, speed), countdown lights, pause and the results table. Buttons
// register themselves each frame; the main loop hit-tests mouse clicks.

import { clamp, formatTime, ordinal, TAU } from './util.js';
import { CENTER, SHORTCUT, WORLD } from './track.js';
import { ITEMS } from './items.js';
import { CONTROLS_TEXT } from './input.js';
import { drawItemIcon, roundRect } from './render.js';

export const PLAYER_COLORS = [
  { name: 'Lantern Gold', color: '#ffcf4d', dark: '#c98f16' },
  { name: 'Festival Red', color: '#ff5d5d', dark: '#c23333' },
  { name: 'Jade', color: '#2fd6a3', dark: '#159a72' },
  { name: 'Indigo', color: '#6c7bff', dark: '#4250c9' },
  { name: 'Peony Pink', color: '#ff8fd0', dark: '#d656a4' },
  { name: 'Tangerine', color: '#ffa53d', dark: '#d6771f' },
];

const INK = '#f6ecd9';
const DIM = 'rgba(246,236,217,0.72)';
const PANEL = 'rgba(13,17,36,0.82)';
const GOLD = '#ffcf4d';

export class Hud {
  constructor() {
    this.buttons = [];
  }

  beginFrame() {
    this.buttons = [];
  }

  button(ctx, id, x, y, w, h, label, opts = {}) {
    const hover = opts.mouse && opts.mouse.x >= x && opts.mouse.x <= x + w && opts.mouse.y >= y && opts.mouse.y <= y + h;
    this.buttons.push({ id, x, y, w, h });
    ctx.save();
    ctx.fillStyle = opts.selected ? GOLD : hover ? 'rgba(255,207,77,0.28)' : 'rgba(24,30,58,0.9)';
    roundRect(ctx, x, y, w, h, 12);
    ctx.fill();
    ctx.strokeStyle = opts.selected ? '#fff3c4' : 'rgba(255,207,77,0.55)';
    ctx.lineWidth = opts.selected ? 3 : 1.6;
    ctx.stroke();
    ctx.fillStyle = opts.selected ? '#4a2f00' : INK;
    ctx.font = `${opts.big ? '800 27px' : '700 19px'} system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, x + w / 2, y + h / 2 + 1);
    ctx.restore();
    return hover;
  }

  panel(ctx, x, y, w, h) {
    ctx.save();
    ctx.fillStyle = PANEL;
    roundRect(ctx, x, y, w, h, 18);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,207,77,0.4)';
    ctx.lineWidth = 1.6;
    ctx.stroke();
    ctx.restore();
  }

  drawTitle(ctx, w, h, game, time) {
    // Night gradient wash over the live parade behind the menu.
    const g = ctx.createLinearGradient(0, 0, w, 0);
    g.addColorStop(0, 'rgba(8,11,28,0.88)');
    g.addColorStop(0.58, 'rgba(8,11,28,0.62)');
    g.addColorStop(1, 'rgba(8,11,28,0.25)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);

    // Hanging lanterns across the top.
    for (let i = 0; i < 9; i++) {
      const x = 70 + i * 145;
      const y = 34 + Math.sin(time * 1.3 + i * 1.4) * 5;
      ctx.strokeStyle = 'rgba(0,0,0,0.6)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, y - 14);
      ctx.stroke();
      const colors = ['#ffb347', '#ff7e67', '#ffd166', '#ff9ecf'];
      ctx.fillStyle = colors[i % colors.length];
      ctx.beginPath();
      ctx.ellipse(x, y, 15, 19, 0, 0, TAU);
      ctx.fill();
      ctx.fillStyle = 'rgba(255,240,200,0.85)';
      ctx.beginPath();
      ctx.ellipse(x, y, 7, 12, 0, 0, TAU);
      ctx.fill();
    }

    ctx.textAlign = 'left';
    ctx.fillStyle = GOLD;
    ctx.font = '800 21px system-ui, sans-serif';
    ctx.fillText('T H E   P A P E R   L A N T E R N   G R A N D   P R I X', 64, 108);
    ctx.font = '900 92px Georgia, serif';
    ctx.fillStyle = '#fff6e0';
    ctx.shadowColor = 'rgba(255,160,60,0.55)';
    ctx.shadowBlur = 26;
    ctx.fillText('Lantern Drift', 58, 196);
    ctx.shadowBlur = 0;
    ctx.font = '400 21px Georgia, serif';
    ctx.fillStyle = DIM;
    ctx.fillText('Eight karts, one canal-side night market, and a plank bridge', 64, 234);
    ctx.fillText('nobody admits to using. Drift for boost. Mind the firecrackers.', 64, 262);

    const mouse = game.input.mouse;
    ctx.font = '800 16px system-ui, sans-serif';
    ctx.fillStyle = GOLD;
    ctx.fillText('RIVALS', 64, 308);
    const diffs = [['cozy', 'Cozy'], ['spicy', 'Spicy'], ['inferno', 'Inferno']];
    diffs.forEach(([id, label], i) => {
      this.button(ctx, 'diff:' + id, 64 + i * 148, 322, 136, 48, label, {
        mouse, selected: game.settings.difficulty === id,
      });
    });
    ctx.fillText('LAPS', 64, 402);
    [1, 3, 5].forEach((laps, i) => {
      this.button(ctx, 'laps:' + laps, 64 + i * 148, 416, 136, 48, laps + (laps === 1 ? ' lap' : ' laps'), {
        mouse, selected: game.settings.laps === laps,
      });
    });
    ctx.fillText('YOUR KART', 64, 496);
    PLAYER_COLORS.forEach((c, i) => {
      const x = 64 + i * 74;
      this.buttons.push({ id: 'color:' + i, x, y: 510, w: 62, h: 48 });
      ctx.save();
      ctx.fillStyle = c.color;
      roundRect(ctx, x, 510, 62, 48, 12);
      ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.85)';
      ctx.fillRect(x, 529, 62, 9);
      if (game.settings.colorIndex === i) {
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 3.4;
        roundRect(ctx, x - 3, 507, 68, 54, 14);
        ctx.stroke();
      }
      ctx.restore();
    });
    ctx.fillStyle = DIM;
    ctx.font = '600 16px system-ui, sans-serif';
    ctx.fillText(PLAYER_COLORS[game.settings.colorIndex].name, 64, 586);

    this.button(ctx, 'start', 64, 606, 424, 64, '🏮  START THE RACE', { mouse, big: true, selected: true });

    // Controls card, bottom right.
    const cw = 392;
    const ch = 276;
    const cx = w - cw - 44;
    const cy = h - ch - 40;
    this.panel(ctx, cx, cy, cw, ch);
    ctx.fillStyle = GOLD;
    ctx.font = '800 17px system-ui, sans-serif';
    ctx.fillText('HOW TO RACE', cx + 24, cy + 36);
    ctx.font = '600 16.5px system-ui, sans-serif';
    CONTROLS_TEXT.forEach(([keys, what], i) => {
      const y = cy + 66 + i * 25;
      ctx.fillStyle = '#fff6e0';
      ctx.fillText(keys, cx + 24, y);
      ctx.fillStyle = DIM;
      ctx.textAlign = 'right';
      ctx.fillText(what, cx + cw - 24, y);
      ctx.textAlign = 'left';
    });
    ctx.fillStyle = GOLD;
    ctx.font = 'italic 600 15.5px Georgia, serif';
    ctx.fillText('Psst — the bamboo bridge north of the pond is legal.', cx + 24, cy + ch - 18);
  }

  drawHud(ctx, w, h, game, time) {
    const race = game.race;
    const player = race.player;
    ctx.textBaseline = 'middle';

    // Position tower, top left.
    const towerW = 196;
    const rowH = 27;
    this.panel(ctx, 18, 16, towerW, rowH * race.karts.length + 16);
    const order = [...race.karts].sort((a, b) => a.position - b.position);
    order.forEach((kart, i) => {
      const y = 24 + i * rowH + rowH / 2;
      if (kart.isPlayer) {
        ctx.fillStyle = 'rgba(255,207,77,0.2)';
        roundRect(ctx, 24, y - rowH / 2 + 2, towerW - 12, rowH - 3, 7);
        ctx.fill();
      }
      ctx.fillStyle = DIM;
      ctx.font = '800 15px system-ui, sans-serif';
      ctx.textAlign = 'left';
      ctx.fillText(String(i + 1), 34, y);
      ctx.fillStyle = kart.color;
      roundRect(ctx, 56, y - 8, 22, 16, 5);
      ctx.fill();
      ctx.fillStyle = kart.isPlayer ? '#ffe9b8' : INK;
      ctx.font = kart.isPlayer ? '800 16px system-ui, sans-serif' : '600 16px system-ui, sans-serif';
      ctx.fillText(kart.name, 86, y);
      if (kart.finished) {
        ctx.fillStyle = GOLD;
        ctx.textAlign = 'right';
        ctx.font = '800 14px system-ui, sans-serif';
        ctx.fillText('🏁', 18 + towerW - 12, y);
        ctx.textAlign = 'left';
      }
    });

    // Lap + clock, top centre.
    this.panel(ctx, w / 2 - 170, 16, 340, 62);
    ctx.textAlign = 'center';
    ctx.fillStyle = INK;
    ctx.font = '900 30px system-ui, sans-serif';
    const lapShown = clamp(player.lap, 1, race.laps);
    ctx.fillText(`LAP ${lapShown}/${race.laps}`, w / 2 - 78, 48);
    ctx.font = '700 24px ui-monospace, monospace';
    ctx.fillStyle = GOLD;
    ctx.fillText(formatTime(race.time), w / 2 + 92, 48);

    // Big position, under the tower.
    ctx.textAlign = 'left';
    ctx.font = '900 64px Georgia, serif';
    ctx.fillStyle = '#fff6e0';
    ctx.shadowColor = 'rgba(0,0,0,0.6)';
    ctx.shadowBlur = 10;
    ctx.fillText(ordinal(player.position), 24, 292);
    ctx.shadowBlur = 0;
    ctx.font = '700 17px system-ui, sans-serif';
    ctx.fillStyle = DIM;
    ctx.fillText('of ' + race.karts.length, 118, 306);
    if (player.bestLap !== Infinity) {
      ctx.font = '600 15.5px ui-monospace, monospace';
      ctx.fillText('best ' + formatTime(player.bestLap), 26, 334);
    }

    this.drawMinimap(ctx, w - 262, 16, 244, 178, race, time);

    // Item slot, bottom left. Clickable, like the Space key.
    const slotX = 22;
    const slotY = h - 128;
    this.panel(ctx, slotX, slotY, 106, 106);
    this.buttons.push({ id: 'item', x: slotX, y: slotY, w: 106, h: 106 });
    ctx.textAlign = 'center';
    if (player.rouletteTime > 0) {
      const kinds = Object.keys(ITEMS);
      const kind = kinds[Math.floor(time * 14) % kinds.length];
      drawItemIcon(ctx, kind, slotX + 53, slotY + 46, 62, time);
      ctx.fillStyle = DIM;
      ctx.font = '700 14px system-ui, sans-serif';
      ctx.fillText('…', slotX + 53, slotY + 90);
    } else if (player.item) {
      drawItemIcon(ctx, player.item, slotX + 53, slotY + 44, 66, time);
      ctx.fillStyle = GOLD;
      ctx.font = '800 15px system-ui, sans-serif';
      const label = player.item === 'triple' ? `BOOST x${player.itemCount}` : ITEMS[player.item].short;
      ctx.fillText(label, slotX + 53, slotY + 90);
    } else {
      ctx.strokeStyle = 'rgba(246,236,217,0.25)';
      ctx.lineWidth = 2.4;
      ctx.setLineDash([7, 7]);
      roundRect(ctx, slotX + 22, slotY + 16, 62, 62, 12);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = DIM;
      ctx.font = '700 13.5px system-ui, sans-serif';
      ctx.fillText('NO ITEM', slotX + 53, slotY + 92);
    }
    ctx.fillStyle = DIM;
    ctx.font = '600 13px system-ui, sans-serif';
    ctx.fillText('SPACE / click', slotX + 53, slotY - 14);

    // Speed + drift charge, bottom right.
    const kmh = Math.round(Math.abs(player.forwardSpeed) * 0.32);
    ctx.textAlign = 'right';
    ctx.font = '900 52px system-ui, sans-serif';
    ctx.fillStyle = '#fff6e0';
    ctx.shadowColor = 'rgba(0,0,0,0.6)';
    ctx.shadowBlur = 8;
    ctx.fillText(String(kmh), w - 92, h - 58);
    ctx.shadowBlur = 0;
    ctx.font = '700 17px system-ui, sans-serif';
    ctx.fillStyle = DIM;
    ctx.fillText('km/h', w - 26, h - 44);
    // Drift meter: fills blue, then orange for the big boost.
    const barW = 230;
    const barX = w - barW - 26;
    const barY = h - 112;
    ctx.fillStyle = 'rgba(13,17,36,0.75)';
    roundRect(ctx, barX, barY, barW, 17, 8);
    ctx.fill();
    const charge = clamp(player.driftCharge / 1.55, 0, 1);
    if (charge > 0) {
      ctx.fillStyle = player.driftTier === 2 ? '#ff9f43' : player.driftTier === 1 ? '#54c8ff' : 'rgba(160,200,255,0.65)';
      roundRect(ctx, barX + 2, barY + 2, (barW - 4) * charge, 13, 6);
      ctx.fill();
    }
    ctx.fillStyle = DIM;
    ctx.font = '700 13px system-ui, sans-serif';
    ctx.fillText(player.drifting ? (player.driftTier ? 'RELEASE FOR BOOST!' : 'DRIFTING…') : 'DRIFT', w - 26, barY - 14);
    ctx.textAlign = 'left';
  }

  drawMinimap(ctx, x, y, w, h, race, time) {
    this.panel(ctx, x, y, w, h);
    const pad = 16;
    const sx = (w - pad * 2) / WORLD.w;
    const sy = (h - pad * 2) / WORLD.h;
    const px = (wx) => x + pad + wx * sx;
    const py = (wy) => y + pad + wy * sy;
    ctx.save();
    ctx.beginPath();
    CENTER.forEach((s, i) => {
      if (i === 0) ctx.moveTo(px(s.x), py(s.y));
      else if (i % 4 === 0) ctx.lineTo(px(s.x), py(s.y));
    });
    ctx.closePath();
    ctx.lineWidth = 9;
    ctx.strokeStyle = 'rgba(232,220,195,0.32)';
    ctx.lineJoin = 'round';
    ctx.stroke();
    ctx.lineWidth = 5.5;
    ctx.strokeStyle = '#8b93b8';
    ctx.stroke();
    // The shortcut, dashed in bamboo tan.
    ctx.beginPath();
    SHORTCUT.forEach((p, i) => {
      if (i === 0) ctx.moveTo(px(p.x), py(p.y));
      else ctx.lineTo(px(p.x), py(p.y));
    });
    ctx.setLineDash([4, 4]);
    ctx.lineWidth = 3;
    ctx.strokeStyle = '#d9a05b';
    ctx.stroke();
    ctx.setLineDash([]);
    // Start line tick.
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(px(CENTER[0].x) - 2, py(CENTER[0].y) - 6, 4, 12);
    for (const kart of race.karts) {
      if (kart.isPlayer) continue;
      ctx.fillStyle = kart.color;
      ctx.beginPath();
      ctx.arc(px(kart.x), py(kart.y), 4.6, 0, TAU);
      ctx.fill();
      ctx.strokeStyle = 'rgba(10,12,26,0.8)';
      ctx.lineWidth = 1.4;
      ctx.stroke();
    }
    const p = race.player;
    const pulse = 6.4 + Math.sin(time * 6) * 1.4;
    ctx.fillStyle = p.color;
    ctx.beginPath();
    ctx.arc(px(p.x), py(p.y), pulse, 0, TAU);
    ctx.fill();
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 2.4;
    ctx.stroke();
    ctx.restore();
  }

  drawBanner(ctx, w, text, sub, alpha) {
    ctx.save();
    ctx.globalAlpha = clamp(alpha, 0, 1);
    ctx.textAlign = 'center';
    ctx.font = '900 62px Georgia, serif';
    ctx.fillStyle = '#fff6e0';
    ctx.shadowColor = 'rgba(255,150,50,0.7)';
    ctx.shadowBlur = 24;
    ctx.fillText(text, w / 2, 196);
    ctx.shadowBlur = 0;
    if (sub) {
      ctx.font = 'italic 600 23px Georgia, serif';
      ctx.fillStyle = GOLD;
      ctx.fillText(sub, w / 2, 238);
    }
    ctx.restore();
  }

  drawCountdown(ctx, w, h, count, revving) {
    // Three lanterns light in turn, then all flash green-gold for GO.
    const cx = w / 2;
    const cy = 146;
    this.panel(ctx, cx - 128, cy - 46, 256, 92);
    for (let i = 0; i < 3; i++) {
      const x = cx - 72 + i * 72;
      const lit = count <= 0 || count <= 3 - i;
      const go = count <= 0;
      ctx.save();
      if (lit) {
        ctx.shadowColor = go ? '#7dff9a' : '#ff7e67';
        ctx.shadowBlur = 30;
      }
      ctx.fillStyle = lit ? (go ? '#7dff9a' : '#ff6b57') : 'rgba(120,110,130,0.4)';
      ctx.beginPath();
      ctx.ellipse(x, cy, 24, 30, 0, 0, TAU);
      ctx.fill();
      ctx.restore();
      ctx.fillStyle = 'rgba(255,255,255,0.75)';
      ctx.beginPath();
      ctx.ellipse(x - 6, cy - 9, 7, 11, 0.3, 0, TAU);
      ctx.fill();
    }
    ctx.textAlign = 'center';
    ctx.font = '900 54px Georgia, serif';
    ctx.fillStyle = '#fff6e0';
    ctx.shadowColor = 'rgba(0,0,0,0.65)';
    ctx.shadowBlur = 12;
    ctx.fillText(count > 0 ? String(Math.ceil(count)) : 'GO!', cx, cy + 118);
    ctx.shadowBlur = 0;
    ctx.font = '600 18px system-ui, sans-serif';
    ctx.fillStyle = revving ? GOLD : DIM;
    ctx.fillText(revving ? 'Revving… release on GO for a rocket start!' : 'Hold W to rev — let go as the lanterns turn green', cx, cy + 158);
  }

  drawPause(ctx, w, h, game) {
    ctx.fillStyle = 'rgba(6,8,22,0.66)';
    ctx.fillRect(0, 0, w, h);
    const pw = 430;
    const ph = 470;
    const x = (w - pw) / 2;
    const y = (h - ph) / 2;
    this.panel(ctx, x, y, pw, ph);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#fff6e0';
    ctx.font = '900 44px Georgia, serif';
    ctx.fillText('Paused', w / 2, y + 62);
    ctx.fillStyle = DIM;
    ctx.font = 'italic 600 18px Georgia, serif';
    ctx.fillText('The lanterns wait for no one. Well, just this once.', w / 2, y + 98);
    const mouse = game.input.mouse;
    this.button(ctx, 'resume', x + 65, y + 128, 300, 56, 'Resume race', { mouse, big: true });
    this.button(ctx, 'restart', x + 65, y + 198, 300, 56, 'Restart race', { mouse });
    this.button(ctx, 'menu', x + 65, y + 268, 300, 56, 'Back to title', { mouse });
    ctx.font = '600 15.5px system-ui, sans-serif';
    ctx.fillStyle = DIM;
    CONTROLS_TEXT.slice(0, 4).forEach(([keys, what], i) => {
      ctx.fillText(`${keys} — ${what}`, w / 2, y + 362 + i * 25);
    });
  }

  drawResults(ctx, w, h, game, time) {
    const race = game.race;
    ctx.fillStyle = 'rgba(6,8,22,0.55)';
    ctx.fillRect(0, 0, w, h);
    const pw = 640;
    const ph = 600;
    const x = (w - pw) / 2;
    const y = (h - ph) / 2;
    this.panel(ctx, x, y, pw, ph);
    ctx.textAlign = 'center';
    const playerPos = race.player.position;
    ctx.fillStyle = GOLD;
    ctx.font = '800 19px system-ui, sans-serif';
    ctx.fillText('PAPER LANTERN GRAND PRIX — RESULTS', w / 2, y + 44);
    ctx.fillStyle = '#fff6e0';
    ctx.font = '900 52px Georgia, serif';
    const headline = playerPos === 1 ? 'You win the Grand Prix! 🏮'
      : playerPos <= 3 ? `On the podium — ${ordinal(playerPos)}!`
        : `${ordinal(playerPos)} place`;
    ctx.fillText(headline, w / 2, y + 98);

    const order = [...race.karts].sort((a, b) => a.position - b.position);
    const winnerTime = order[0].finishTime || race.time;
    order.forEach((kart, i) => {
      const ry = y + 140 + i * 42;
      if (kart.isPlayer) {
        ctx.fillStyle = 'rgba(255,207,77,0.18)';
        roundRect(ctx, x + 26, ry - 19, pw - 52, 38, 10);
        ctx.fill();
      }
      ctx.textAlign = 'left';
      ctx.fillStyle = i === 0 ? GOLD : DIM;
      ctx.font = '900 24px Georgia, serif';
      ctx.fillText(ordinal(i + 1), x + 48, ry);
      ctx.fillStyle = kart.color;
      roundRect(ctx, x + 118, ry - 13, 34, 26, 7);
      ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.85)';
      ctx.fillRect(x + 118, ry - 3, 34, 6);
      ctx.fillStyle = INK;
      ctx.font = kart.isPlayer ? '800 21px system-ui, sans-serif' : '600 21px system-ui, sans-serif';
      ctx.fillText(kart.name + (i === 0 ? '  👑' : ''), x + 166, ry);
      ctx.textAlign = 'right';
      ctx.font = '600 19px ui-monospace, monospace';
      ctx.fillStyle = DIM;
      const timeText = kart.finished
        ? (i === 0 ? formatTime(kart.finishTime) : '+' + (kart.finishTime - winnerTime).toFixed(2) + 's')
        : 'DNF';
      ctx.fillText(timeText, x + pw - 140, ry);
      ctx.fillText(kart.bestLap !== Infinity ? formatTime(kart.bestLap) : '—', x + pw - 44, ry);
    });
    ctx.textAlign = 'right';
    ctx.fillStyle = DIM;
    ctx.font = '700 14px system-ui, sans-serif';
    ctx.fillText('TIME', x + pw - 140, y + 122);
    ctx.fillText('BEST LAP', x + pw - 44, y + 122);

    const mouse = game.input.mouse;
    this.button(ctx, 'rematch', x + 70, y + ph - 86, 240, 58, 'Rematch', { mouse, big: true, selected: true });
    this.button(ctx, 'menu', x + pw - 310, y + ph - 86, 240, 58, 'Title screen', { mouse });
    void time;
  }
}
