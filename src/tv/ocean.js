// The ocean: an 8-bit canvas scene with zones, creatures, divers, particles and the finale.
import { drawDiver, drawFish, drawGrid, DIVER_W, DIVER_H } from '../shared/sprites.js';
import { colorById } from '../core/colors.js';

export const SEAFLOOR = 700;
const PX = 3; // css pixels per internal pixel
const ZONES = [
  [0, '#3fa9f5', 'SUNLIT'], [60, '#1f7fc4', 'REEF'], [160, '#0f4f8a', 'TWILIGHT'],
  [300, '#0a2550', 'MIDNIGHT'], [450, '#060f26', 'ABYSS'], [600, '#03060f', 'THE BOTTOM'], [700, '#020308', ''],
];

const hex = (h) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
function zoneColor(d) {
  for (let i = 0; i < ZONES.length - 1; i++) {
    const [d0, c0] = ZONES[i]; const [d1, c1] = ZONES[i + 1];
    if (d <= d1) {
      const t = Math.max(0, (d - d0) / (d1 - d0));
      const a = hex(c0); const b = hex(c1);
      // quantize for an 8-bit banded look
      const q = Math.round(t * 6) / 6;
      return `rgb(${a.map((v, k) => Math.round(v + (b[k] - v) * q)).join(',')})`;
    }
  }
  return ZONES[ZONES.length - 1][1];
}

const BOAT = [
  '......M.........',
  '......MFFF......',
  '......MFFFF.....',
  '......M.........',
  'WWWWWWWWWWWWWWWW',
  '.BBBBBBBBBBBBBB.',
  '..BBBBBBBBBBBB..',
  '...bbbbbbbbbb...',
];
const BOAT_PAL = { M: '#5a3a1a', F: '#e63946', W: '#f1f1f1', B: '#8b5a2b', b: '#5a3a1a' };
const JELLY = ['.JJJJ.', 'JJJJJJ', 'JjJJjJ', 'J.J.J.', '.J.J.J', 'J.J.J.'];
const ANGLER = [
  '....L.......',
  '.....l......',
  '......l.....',
  '..AAAAAAA...',
  '.AAeAAAAAAA.',
  'AtAtAtAAAAAA',
  'AAAAAAAAAA.A',
  '.AAAAAAAAAAA',
  '..AAAAAAA..A',
];
const EEL = [
  '..GGG.............',
  '.GeGGG.........GG.',
  'GtGtGGGG.....GGGG.',
  '.GGGGGGGGGGGGGG...',
  '......GGGGGG......',
];
const SKULLFISH = ['.WWWW..W', 'WkWWWWWW', 'WWWWWW.W', '.WWWW..W', '..W.W...'];
const CHEST = [
  '.YYYYYYYYYY.',
  'YBBBBBBBBBBY',
  'YBBBBBBBBBBY',
  'YYYYYkkYYYYY',
  'YBBBBkkBBBBY',
  'YBBBBBBBBBBY',
  'YYYYYYYYYYYY',
];
const CHEST_OPEN = [
  '.YYYYYYYYYY.',
  'YBBBBBBBBBBY',
  'YgGgGgGgGgGY',
  'YYYYYkkYYYYY',
  'YBBBBkkBBBBY',
  'YBBBBBBBBBBY',
  'YYYYYYYYYYYY',
];
const CHEST_PAL = { Y: '#ffd23f', B: '#8b4513', k: '#1a1a2e', g: '#fff79a', G: '#ffb703' };

export class Ocean {
  constructor(canvas) {
    this.cv = canvas;
    this.ctx = canvas.getContext('2d');
    this.divers = new Map(); // pid -> {pid,color,helmet,name,lane,disp,target,from,t0,dur,bounce,mark}
    this.particles = [];
    this.pops = [];
    this.mode = 'game'; // 'lobby' | 'game' | 'finale'
    this.shake = 0;
    this.flash = 0;
    this.dim = 0;
    this.creature = null;
    this.finale = null;
    this.t = 0;
    this.decor = makeDecor();
    this.resize();
    addEventListener('resize', () => this.resize());
    const loop = (ts) => { this.t = ts / 1000; this.draw(); requestAnimationFrame(loop); };
    requestAnimationFrame(loop);
  }

  resize() {
    const r = this.cv.getBoundingClientRect();
    this.W = Math.max(64, Math.floor(r.width / PX));
    this.H = Math.max(64, Math.floor(r.height / PX));
    this.cv.width = this.W; this.cv.height = this.H;
    this.ctx.imageSmoothingEnabled = false;
  }

  // ---- geometry ----
  get top() { return Math.round(this.H * 0.12); }
  get bottom() { return this.H - 10; }
  depthY(d) { return this.top + (this.bottom - this.top) * (d / SEAFLOOR); }
  laneX(i, n) {
    const left = 34; const w = this.W - left - 6;
    const lw = w / Math.max(n, 1);
    return Math.round(left + lw * i + lw / 2 - DIVER_W / 2);
  }

  // ---- diver management ----
  setPlayers(players) {
    const ids = new Set(players.map((p) => p.pid));
    for (const id of [...this.divers.keys()]) if (!ids.has(id)) this.divers.delete(id);
    players.forEach((p, i) => {
      let d = this.divers.get(p.pid);
      if (!d) {
        d = { pid: p.pid, disp: p.depth, target: p.depth, from: p.depth, t0: 0, dur: 0, bounce: 0, mark: '' };
        this.divers.set(p.pid, d);
        this.splash(p.pid);
      }
      Object.assign(d, { color: p.color, helmet: p.helmet, name: p.name, lane: i, n: players.length, online: p.online });
    });
  }
  syncDepths(players) {
    for (const p of players) {
      const d = this.divers.get(p.pid);
      if (d && d.dur === 0) { d.disp = d.target = p.depth; }
    }
  }
  plunge(pid, depth, dur = 2.4) {
    const d = this.divers.get(pid);
    if (!d) return;
    d.from = d.disp; d.target = depth; d.t0 = this.t; d.dur = dur;
  }
  bounce(pid) { const d = this.divers.get(pid); if (d) d.bounce = this.t; }
  setMark(pid, mark) { const d = this.divers.get(pid); if (d) d.mark = mark; }
  clearMarks() { for (const d of this.divers.values()) d.mark = ''; }

  pos(d) {
    const x = this.laneX(d.lane, d.n);
    if (this.mode === 'lobby') {
      // sit on the boat (spread around it)
      const cx = this.W / 2;
      const row = d.lane < 10 ? 0 : 1;
      const inRow = row === 0 ? Math.min(10, d.n) : d.n - 10;
      const idx = row === 0 ? d.lane : d.lane - 10;
      const spacing = 13;
      const x2 = Math.round(cx - (inRow * spacing) / 2 + idx * spacing + (row ? 6 : 0));
      const deck = this.top + (row ? 4 : 0);
      return { x: x2, y: deck - DIVER_H + Math.round(Math.sin(this.t * 3 + d.lane) * 0.6) };
    }
    const y = this.depthY(d.disp) - DIVER_H / 2;
    return { x, y };
  }
  boatX() { return Math.round(this.W / 2 - 8); }

  // ---- effects ----
  splash(pid) {
    const d = this.divers.get(pid); if (!d) return;
    for (let i = 0; i < 12; i++) this.particles.push({ kind: 'drop', pid, x: 0, y: 0, vx: (Math.random() - 0.5) * 40, vy: -Math.random() * 50 - 20, life: 0.8, t0: this.t });
  }
  pop(pid, text, color = '#ffd23f', big = false) {
    this.pops.push({ pid, text, color, big, t0: this.t, life: 2.6 });
  }
  fireworks(x, y, n = 1) {
    for (let k = 0; k < n; k++) {
      const cx = x ?? 20 + Math.random() * (this.W - 40);
      const cy = y ?? 20 + Math.random() * (this.H * 0.5);
      const col = ['#ffd23f', '#e63946', '#3a86ff', '#46d369', '#ff6bd6', '#ffffff'][Math.floor(Math.random() * 6)];
      for (let i = 0; i < 28; i++) {
        const a = (i / 28) * Math.PI * 2; const sp = 30 + Math.random() * 30;
        this.particles.push({ kind: 'spark', x: cx, y: cy, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, life: 1.3, t0: this.t, col, world: false });
      }
    }
  }
  startCreature() { this.creature = { t0: this.t, dur: 7 }; }

  // ---- finale ----
  startFinale(players) {
    const ranked = players.slice().sort((a, b) => a.depth - b.depth);
    const n = ranked.length;
    const maxDepth = Math.max(10, ...ranked.map((p) => p.depth));
    const best = ranked.length ? ranked[ranked.length - 1].depth : 0;
    const winners = ranked.filter((p) => p.depth === best).map((p) => p.pid);
    ranked.forEach((p, i) => {
      const d = this.divers.get(p.pid);
      if (d) { d.lane = i; d.n = n; d.disp = d.target = p.depth; d.dur = 0; d.mark = ''; }
    });
    this.mode = 'finale';
    this.finale = { t0: this.t, maxDepth, winners, phase: 'pan', chestY: null, chestOpen: false, scale: 4 };
  }
  finaleState() { return this.finale; }

  // ---- drawing ----
  worldY(d) {
    if (this.mode !== 'finale') return this.depthY(d);
    const f = this.finale;
    return 40 + d * (this.H / 700) * f.scale;
  }

  camY() {
    if (this.mode !== 'finale') return 0;
    const f = this.finale;
    const target = this.worldY(f.maxDepth) - this.H * 0.55;
    const panDur = 3 + Math.min(7, f.maxDepth / 70);
    f.panDur = panDur;
    const k = Math.min(1, (this.t - f.t0 - 1) / panDur);
    const e = k < 0 ? 0 : k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2;
    return Math.max(0, target) * e;
  }

  draw() {
    const { ctx, W, H } = this;
    const t = this.t;
    ctx.save();
    if (this.shake > 0) {
      ctx.translate(Math.round((Math.random() - 0.5) * this.shake), Math.round((Math.random() - 0.5) * this.shake));
    }
    const cam = this.camY();
    this.drawBackground(cam);
    this.drawDecor(cam);
    if (this.creature) this.drawCreature(cam);
    if (this.dim > 0) { ctx.fillStyle = `rgba(0,0,0,${this.dim})`; ctx.fillRect(0, 0, W, H); }
    this.drawDivers(cam);
    this.drawParticles(cam);
    this.drawPops(cam);
    if (this.mode === 'finale') this.drawFinaleExtras(cam);
    ctx.restore();
    if (this.flash > 0) {
      ctx.fillStyle = `rgba(255,215,64,${Math.min(0.7, this.flash)})`;
      ctx.fillRect(0, 0, W, H);
      this.flash = Math.max(0, this.flash - 0.04);
    }
    this.shake = Math.max(0, this.shake * 0.9 - 0.05);
    void t;
  }

  drawBackground(cam) {
    const { ctx, W, H } = this;
    const surf = this.worldY(0) - cam;
    // sky
    if (surf > 0) {
      ctx.fillStyle = '#8fd3ff'; ctx.fillRect(0, 0, W, surf);
      ctx.fillStyle = '#b9e6ff'; ctx.fillRect(0, 0, W, Math.max(0, surf * 0.4));
      // sun
      ctx.fillStyle = '#fff1a8'; ctx.fillRect(W - 40, Math.max(2, surf - 34), 12, 12);
      ctx.fillStyle = '#ffd23f'; ctx.fillRect(W - 38, Math.max(4, surf - 32), 8, 8);
      // clouds
      ctx.fillStyle = '#ffffff';
      for (let i = 0; i < 3; i++) {
        const cx = ((this.t * 4 + i * 97) % (W + 40)) - 20;
        const cy = Math.max(2, surf - 28 + i * 6);
        ctx.fillRect(cx, cy, 18, 4); ctx.fillRect(cx + 4, cy - 3, 9, 3);
      }
    }
    // water bands every 2px
    for (let y = Math.max(0, Math.floor(surf)); y < H; y += 2) {
      const d = this.mode === 'finale'
        ? (y + cam - 40) / ((this.H / 700) * this.finale.scale)
        : ((y - this.top) / (this.bottom - this.top)) * SEAFLOOR;
      ctx.fillStyle = zoneColor(Math.max(0, Math.min(SEAFLOOR, d)));
      ctx.fillRect(0, y, W, 2);
    }
    // waves
    if (surf > -4 && surf < H) {
      ctx.fillStyle = '#d6f3ff';
      for (let x = 0; x < W; x += 8) {
        const off = Math.round(Math.sin(this.t * 2 + x * 0.15) * 1.5);
        ctx.fillRect(x, surf - 1 + off, 5, 2);
      }
    }
    // seafloor
    const floor = this.worldY(SEAFLOOR) - cam;
    if (floor < H + 10) {
      ctx.fillStyle = '#3b2f1e'; ctx.fillRect(0, floor, W, H - floor + 20);
      ctx.fillStyle = '#5a4a2e';
      for (let x = 0; x < W; x += 6) ctx.fillRect(x, floor + ((x * 7) % 3), 3, 1);
    }
    // depth ruler
    if (this.mode !== 'lobby') {
      ctx.font = '8px Pixel';
      ctx.textBaseline = 'middle';
      const step = this.mode === 'finale' ? 50 : 100;
      for (let m = 0; m <= SEAFLOOR; m += step) {
        const y = Math.round(this.worldY(m) - cam);
        if (y < -5 || y > H + 5) continue;
        ctx.fillStyle = 'rgba(255,255,255,0.35)';
        ctx.fillRect(0, y, 4, 1);
        for (let x = 30; x < W; x += 6) ctx.fillRect(x, y, 2, 1);
        ctx.fillStyle = 'rgba(255,255,255,0.7)';
        ctx.fillText(m === SEAFLOOR ? 'FLOOR' : m + 'm', 2, y + (m === 0 ? 6 : -5));
      }
      // zone names
      ctx.font = '8px Pixel';
      for (let i = 1; i < ZONES.length - 1; i++) {
        const [d0, , name] = ZONES[i];
        const y = Math.round(this.worldY(d0) - cam);
        if (y < 0 || y > H) continue;
        ctx.fillStyle = 'rgba(255,255,255,0.18)';
        ctx.fillText(name, W - name.length * 8 - 4, y + 7);
      }
    }
  }

  drawDecor(cam) {
    const { ctx, W } = this;
    const t = this.t;
    const Y = (d) => this.worldY(d) - cam;
    // boat
    const surf = Y(0);
    if (surf > -20) {
      const bob = Math.round(Math.sin(t * 1.5) * 1);
      const bs = this.mode === 'lobby' ? Math.max(2, Math.min(12, Math.ceil((Math.min(10, this.divers.size) * 13 + 20) / 16))) : 2;
      drawGrid(ctx, BOAT, BOAT_PAL, Math.round(this.W / 2 - 8 * bs), surf - 4 * bs - 2 * bs + bob + (this.mode === 'lobby' ? 2 * bs : 0), bs);
      // gulls
      ctx.fillStyle = '#fff';
      for (let i = 0; i < 2; i++) {
        const gx = (t * 12 + i * 140) % (W + 30) - 15;
        const gy = surf - 30 + i * 5;
        const flap = Math.floor(t * 4 + i) % 2;
        ctx.fillRect(gx, gy + flap, 2, 1); ctx.fillRect(gx + 2, gy + 1 - flap, 1, 1); ctx.fillRect(gx + 3, gy + flap, 2, 1);
      }
    }
    for (const o of this.decor) {
      const y = Y(o.d + Math.sin(t * o.bobS + o.ph) * o.bob);
      if (y < -30 || y > this.H + 30) continue;
      const x = o.vx ? ((o.x + t * o.vx) % (W + 60) + W + 60) % (W + 60) - 30 : (o.x / 400) * W;
      const dir = o.vx >= 0 ? 1 : -1;
      switch (o.kind) {
        case 'fish': drawFish(ctx, x, y, 1, o.col, dir); break;
        case 'school':
          for (let k = 0; k < 6; k++) drawFish(ctx, x + (k % 3) * 9, y + Math.floor(k / 3) * 6 + (k % 2) * 2, 1, o.col, dir);
          break;
        case 'weed': {
          ctx.fillStyle = '#2d8a4e';
          for (let k = 0; k < 14; k++) ctx.fillRect(x + Math.round(Math.sin(t * 1.5 + k * 0.5 + o.ph) * 2), y - k * 2, 2, 2);
          break;
        }
        case 'jelly': {
          const glow = 0.5 + Math.sin(t * 3 + o.ph) * 0.4;
          ctx.globalAlpha = 0.25 * glow; ctx.fillStyle = o.col; ctx.fillRect(x - 3, y - 3, 12, 12); ctx.globalAlpha = 1;
          drawGrid(ctx, JELLY, { J: o.col, j: '#ffffff' }, x, y, 1);
          break;
        }
        case 'dots': {
          for (let k = 0; k < 5; k++) {
            const a = 0.3 + 0.7 * Math.max(0, Math.sin(t * 2 + k + o.ph));
            ctx.fillStyle = `rgba(150,255,230,${a})`;
            ctx.fillRect(x + k * 7 % 23, y + (k * 13) % 17, 1, 1);
          }
          break;
        }
        case 'angler': {
          const lure = 0.6 + 0.4 * Math.sin(t * 5 + o.ph);
          ctx.globalAlpha = 0.35 * lure; ctx.fillStyle = '#fff79a'; ctx.fillRect(x + (dir > 0 ? 6 : 1) - 2, y - 2, 6, 6); ctx.globalAlpha = 1;
          drawGrid(ctx, ANGLER, { A: '#2a3450', e: '#ff4d4d', t: '#ffffff', L: '#fff79a', l: '#556' }, x, y, 1, dir < 0);
          break;
        }
        case 'eyes': {
          const open = Math.sin(t * 0.8 + o.ph) > -0.6;
          if (open) { ctx.fillStyle = o.col; ctx.fillRect(x, y, 2, 1); ctx.fillRect(x + 5, y, 2, 1); }
          break;
        }
        case 'eel': drawGrid(ctx, EEL, { G: '#3d4a3a', e: '#e9ff70', t: '#ddd' }, x, y, 1, dir < 0); break;
        case 'skull': drawGrid(ctx, SKULLFISH, { W: '#b9b9a8', k: '#000' }, x, y, 1, dir < 0); break;
        case 'monster': {
          // big toothy shadow fish
          const s = 2;
          ctx.fillStyle = '#10141f';
          ctx.fillRect(x, y, 22 * s, 9 * s); ctx.fillRect(x + 2 * s, y - 2 * s, 16 * s, 2 * s); ctx.fillRect(x + 2 * s, y + 9 * s, 16 * s, 2 * s);
          ctx.fillRect(dir > 0 ? x - 5 * s : x + 22 * s, y + 2 * s, 5 * s, 5 * s);
          ctx.fillStyle = '#ff3355'; ctx.fillRect(dir > 0 ? x + 17 * s : x + 4 * s, y + 2 * s, s, s);
          ctx.fillStyle = '#e8e8e8';
          for (let k = 0; k < 5; k++) ctx.fillRect(dir > 0 ? x + 20 * s - k * 2 : x + 2 + k * 2, y + 6 * s, 1, 3);
          break;
        }
        case 'wreck': {
          ctx.fillStyle = '#1c1a16';
          ctx.fillRect(x, y, 60, 14); ctx.fillRect(x + 8, y - 10, 4, 10); ctx.fillRect(x + 30, y - 18, 4, 18);
          ctx.fillStyle = '#2b2720'; for (let k = 0; k < 6; k++) ctx.fillRect(x + 6 + k * 9, y + 4, 4, 4);
          break;
        }
        case 'vent': {
          ctx.fillStyle = '#2a2018'; ctx.fillRect(x, y - 8, 8, 10);
          const a = 0.3 + 0.3 * Math.sin(t * 4 + o.ph);
          ctx.fillStyle = `rgba(255,120,40,${a})`; ctx.fillRect(x + 2, y - 10, 4, 3);
          ctx.fillStyle = 'rgba(200,200,200,0.25)';
          for (let k = 0; k < 4; k++) ctx.fillRect(x + 3 + Math.sin(t + k) * 2, y - 12 - ((t * 10 + k * 6) % 24), 2, 2);
          break;
        }
        case 'bones': ctx.fillStyle = '#c9c3a8'; ctx.fillRect(x, y, 6, 1); ctx.fillRect(x - 1, y - 1, 2, 3); ctx.fillRect(x + 5, y - 1, 2, 3); break;
      }
    }
    // the chest waits on the seafloor
    if (this.mode !== 'finale') {
      const fy = Y(SEAFLOOR);
      if (fy < this.H + 10) drawGrid(ctx, CHEST, CHEST_PAL, Math.round(W / 2 - 6), fy - 7, 1);
    }
  }

  drawCreature(cam) {
    const c = this.creature;
    const k = (this.t - c.t0) / c.dur;
    if (k > 1) { this.creature = null; this.dim = 0; return; }
    this.dim = Math.min(0.45, Math.sin(Math.PI * k) * 0.6);
    const { ctx, W } = this;
    const y = this.worldY(350) - cam;
    const x = W + 40 - k * (W + 300);
    // huge silhouette, mostly too big to see in full
    ctx.fillStyle = 'rgba(5,8,14,0.85)';
    const segs = 18;
    for (let i = 0; i < segs; i++) {
      const sx = x + i * 26;
      const sy = y + Math.sin(this.t * 1.5 + i * 0.6) * 10;
      const r = Math.max(8, 44 - Math.abs(i - 4) * 3);
      ctx.fillRect(sx, sy - r, 28, r * 2);
    }
    // fins
    ctx.fillRect(x + 60, y - 70, 30, 30); ctx.fillRect(x + 70, y - 90, 14, 20);
    // one huge glowing eye
    const blink = Math.sin(this.t * 3) > -0.9;
    if (blink) {
      ctx.fillStyle = '#ffef5a'; ctx.fillRect(x + 6, y - 14, 10, 7);
      ctx.fillStyle = '#000'; ctx.fillRect(x + 10, y - 14, 3, 7);
    }
  }

  drawDivers(cam) {
    const { ctx } = this;
    const t = this.t;
    for (const d of this.divers.values()) {
      if (d.dur > 0) {
        const k = Math.min(1, (t - d.t0) / d.dur);
        // ease-in plunge with a small overshoot bounce at the end
        const e = k < 0.85 ? Math.pow(k / 0.85, 2) : 1 + Math.sin((k - 0.85) / 0.15 * Math.PI) * 0.04;
        const prev = d.disp;
        d.disp = d.from + (d.target - d.from) * Math.min(e, 1.04);
        if (Math.random() < 0.8 && Math.abs(d.disp - prev) > 0.05) {
          const p = this.pos(d);
          this.particles.push({ kind: 'bubble', x: p.x + 6 + (Math.random() - 0.5) * 6, y: p.y + cam + 4, vx: 0, vy: -10 - Math.random() * 10, life: 1.2, t0: t, world: true });
        }
        if (k >= 1) { d.disp = d.target; d.dur = 0; }
      }
      const p = this.pos(d);
      let y = p.y - (this.mode === 'finale' ? 0 : 0);
      if (this.mode === 'finale') y = this.worldY(d.disp) - DIVER_H / 2 - cam;
      const by = d.bounce && t - d.bounce < 0.5 ? -Math.round(Math.sin(((t - d.bounce) / 0.5) * Math.PI) * 6) : 0;
      const idle = this.mode === 'game' ? Math.round(Math.sin(t * 2 + d.lane) * 1) : 0;
      const frame = Math.floor(t * 4 + d.lane) % 2;
      drawDiver(ctx, p.x, y + by + idle, 1, d.color, d.helmet, { frame, alpha: d.online === false ? 0.35 : 1 });
      // idle bubbles
      if (Math.random() < 0.01 && this.mode !== 'lobby') this.particles.push({ kind: 'bubble', x: p.x + 7, y: y + cam + 2, vx: 0, vy: -12, life: 1.5, t0: t, world: true });
      if (d.mark) {
        ctx.font = '8px Pixel';
        ctx.textBaseline = 'alphabetic';
        const col = d.mark === '!' ? '#46d369' : '#ffffff';
        ctx.fillStyle = '#000'; ctx.fillRect(p.x + 3, y - 11 + by, 8, 9);
        ctx.fillStyle = col; ctx.fillText(d.mark === '!' ? 'v' : d.mark, p.x + 3, y - 3 + by);
      }
      if (this.mode === 'finale') {
        ctx.font = '8px Pixel';
        ctx.textBaseline = 'alphabetic';
        const label = `${d.name} ${Math.round(d.disp)}m`;
        const w = label.length * 8 + 4;
        const lx = Math.min(this.W - w - 2, Math.max(2, p.x + 6 - w / 2));
        ctx.fillStyle = 'rgba(0,0,0,0.6)'; ctx.fillRect(lx, y + DIVER_H + 2, w, 10);
        ctx.fillStyle = colorById(d.color)?.hex || '#fff';
        ctx.fillText(label, lx + 2, y + DIVER_H + 10);
      }
    }
  }

  drawParticles(cam) {
    const { ctx } = this;
    const t = this.t;
    this.particles = this.particles.filter((p) => t - p.t0 < p.life);
    for (const p of this.particles) {
      const a = (t - p.t0);
      if (p.kind === 'drop') {
        const d = this.divers.get(p.pid); if (!d) continue;
        const base = this.pos(d);
        const x = base.x + 6 + p.vx * a; const y = base.y + p.vy * a + 60 * a * a;
        ctx.fillStyle = '#d6f3ff'; ctx.fillRect(x, y, 1, 1);
      } else if (p.kind === 'bubble') {
        const x = p.x + Math.sin(a * 6 + p.x) * 1.5; const y = p.y + p.vy * a - cam;
        ctx.strokeStyle = 'rgba(200,240,255,0.8)'; ctx.fillStyle = 'rgba(200,240,255,0.5)';
        ctx.fillRect(Math.round(x), Math.round(y), 2, 2);
      } else if (p.kind === 'spark') {
        const x = p.x + p.vx * a; const y = p.y + p.vy * a + 25 * a * a;
        ctx.globalAlpha = Math.max(0, 1 - a / p.life);
        ctx.fillStyle = p.col; ctx.fillRect(Math.round(x), Math.round(y), 2, 2);
        ctx.globalAlpha = 1;
      } else if (p.kind === 'coin') {
        const x = p.x + p.vx * a; const y = p.y + p.vy * a + 60 * a * a - cam;
        ctx.fillStyle = '#ffd23f'; ctx.fillRect(Math.round(x), Math.round(y), 2, 2);
      }
    }
  }

  drawPops(cam) {
    const { ctx } = this;
    const t = this.t;
    this.pops = this.pops.filter((p) => t - p.t0 < p.life);
    for (const p of this.pops) {
      const d = this.divers.get(p.pid); if (!d) continue;
      const a = t - p.t0;
      const pos = this.pos(d);
      const y = (this.mode === 'finale' ? this.worldY(d.disp) - cam : pos.y) - 6 - a * 10;
      const size = p.big ? 16 : 8;
      ctx.font = `${size}px Pixel`;
      ctx.textBaseline = 'alphabetic';
      const w = p.text.length * size;
      const x = Math.min(this.W - w - 1, Math.max(1, pos.x + 6 - w / 2));
      const scale = a < 0.15 ? a / 0.15 : 1;
      ctx.globalAlpha = Math.min(1, (p.life - a) * 2) * scale;
      ctx.fillStyle = '#000'; ctx.fillText(p.text, x + 1, y + 1);
      ctx.fillStyle = p.color; ctx.fillText(p.text, x, y);
      ctx.globalAlpha = 1;
    }
  }

  drawFinaleExtras(cam) {
    const f = this.finale;
    const { ctx } = this;
    const winners = f.winners.map((id) => this.divers.get(id)).filter(Boolean);
    if (!winners.length) return;
    const xs = winners.map((d) => this.pos(d).x);
    const cx = Math.round((Math.min(...xs) + Math.max(...xs)) / 2) + DIVER_W / 2;
    const wy = this.worldY(winners[0].disp) + DIVER_H / 2 - cam;
    if (f.phase === 'drop') {
      const k = Math.min(1, (this.t - f.dropT0) / 1.1);
      f.chestY = -20 + (wy + 1 - -20) * k * k;
      if (k >= 1 && !f.landed) { f.landed = true; this.shake = 8; f.onLand?.(); }
    }
    if (f.chestY != null) {
      drawGrid(ctx, f.chestOpen ? CHEST_OPEN : CHEST, CHEST_PAL, cx - 12, Math.round(f.chestY), 2);
      if (f.chestOpen) {
        for (let i = 0; i < 6; i++) {
          ctx.globalAlpha = (0.18 - i * 0.025) * (0.8 + 0.2 * Math.sin(this.t * 8));
          ctx.fillStyle = '#fff79a';
          ctx.fillRect(cx - 6 - i * 3, f.chestY - 20 - i * 10, 12 + i * 6, 22 + i * 10);
        }
        ctx.globalAlpha = 1;
        if (Math.random() < 0.6) this.particles.push({ kind: 'coin', x: cx + (Math.random() - 0.5) * 10, y: f.chestY + cam, vx: (Math.random() - 0.5) * 50, vy: -50 - Math.random() * 40, life: 1.5, t0: this.t });
      }
    }
  }

  dropChest(onLand) {
    const f = this.finale; if (!f) return;
    f.phase = 'drop'; f.dropT0 = this.t; f.onLand = onLand;
  }
  openChest() { if (this.finale) this.finale.chestOpen = true; }

  setMode(m) {
    this.mode = m;
    if (m !== 'finale') this.finale = null;
  }
}

function makeDecor() {
  const D = [];
  const rnd = (a, b) => a + Math.random() * (b - a);
  const fishCols = ['#ffb703', '#fb8500', '#ff6bd6', '#8ecae6', '#e63946', '#b8f2e6'];
  for (let i = 0; i < 4; i++) D.push({ kind: 'school', d: rnd(70, 150), x: rnd(0, 400), vx: rnd(-12, 12) || 6, col: fishCols[i % 6], bob: 3, bobS: 1, ph: rnd(0, 6) });
  for (let i = 0; i < 6; i++) D.push({ kind: 'fish', d: rnd(10, 170), x: rnd(0, 400), vx: rnd(-18, 18) || 8, col: fishCols[(i + 2) % 6], bob: 2, bobS: 2, ph: rnd(0, 6) });
  for (let i = 0; i < 5; i++) D.push({ kind: 'jelly', d: rnd(170, 300), x: rnd(0, 400), vx: rnd(-3, 3), col: ['#ff6bd6', '#9b5de5', '#00f5d4'][i % 3], bob: 8, bobS: 0.7, ph: rnd(0, 6) });
  for (let i = 0; i < 6; i++) D.push({ kind: 'dots', d: rnd(180, 450), x: rnd(0, 400), vx: 0, bob: 2, bobS: 0.5, ph: rnd(0, 6) });
  for (let i = 0; i < 3; i++) D.push({ kind: 'angler', d: rnd(310, 440), x: rnd(0, 400), vx: rnd(-6, 6) || 3, bob: 3, bobS: 0.6, ph: rnd(0, 6) });
  for (let i = 0; i < 8; i++) D.push({ kind: 'eyes', d: rnd(320, 600), x: rnd(0, 400), vx: 0, col: ['#ff4d4d', '#e9ff70', '#ffffff'][i % 3], bob: 1, bobS: 0.3, ph: rnd(0, 6) });
  for (let i = 0; i < 2; i++) D.push({ kind: 'eel', d: rnd(460, 580), x: rnd(0, 400), vx: rnd(-8, 8) || 4, bob: 4, bobS: 0.8, ph: rnd(0, 6) });
  for (let i = 0; i < 3; i++) D.push({ kind: 'skull', d: rnd(450, 620), x: rnd(0, 400), vx: rnd(-6, 6) || 3, bob: 2, bobS: 0.5, ph: rnd(0, 6) });
  for (let i = 0; i < 2; i++) D.push({ kind: 'monster', d: rnd(500, 640), x: rnd(0, 400), vx: rnd(-5, 5) || 2, bob: 4, bobS: 0.4, ph: rnd(0, 6) });
  D.push({ kind: 'wreck', d: 698, x: 40, vx: 0, bob: 0, bobS: 0, ph: 0 });
  for (let i = 0; i < 3; i++) D.push({ kind: 'vent', d: 700, x: rnd(120, 390), vx: 0, bob: 0, bobS: 0, ph: rnd(0, 6) });
  for (let i = 0; i < 4; i++) D.push({ kind: 'bones', d: 701, x: rnd(0, 400), vx: 0, bob: 0, bobS: 0, ph: 0 });
  for (let i = 0; i < 6; i++) D.push({ kind: 'weed', d: rnd(60, 155), x: i < 3 ? rnd(0, 30) : rnd(370, 400), vx: 0, bob: 0, bobS: 0, ph: rnd(0, 6) });
  return D;
}
