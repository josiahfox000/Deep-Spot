// 8-bit sprites drawn from text grids. Each char maps to a color; '.' is transparent.
import { colorById } from '../core/colors.js';

const DIVER = [
  '............',
  '............',
  '............',
  '....HHHH....',
  '...HGGGGH...',
  '..HGGkkGGH..',
  '..HGGGGGGH..',
  '...HGGGGH...',
  '....HHHH....',
  '...SSSSSS...',
  '..SSTTTTSS..',
  '.S.SSSSSS.S.',
  '.S.TTTTTT.S.',
  '...SS..SS...',
  '...SS..SS...',
  '..FFF..FFF..',
];
const TANK_ROWS = [9, 10, 11, 12];

const HATS = {
  brass: [],
  shark: [[5, 0, 'g'], [5, 1, 'g'], [6, 1, 'g'], [5, 2, 'g'], [6, 2, 'g'], [7, 2, 'g']],
  crown: [[3, 1, 'y'], [5, 1, 'y'], [7, 1, 'y'], [3, 2, 'y'], [4, 2, 'y'], [5, 2, 'y'], [6, 2, 'y'], [7, 2, 'y'], [8, 2, 'y'], [5, 0, 'r']],
  viking: [[1, 2, 'w'], [1, 3, 'w'], [2, 4, 'w'], [10, 2, 'w'], [10, 3, 'w'], [9, 4, 'w'], [1, 1, 'w'], [10, 1, 'w']],
  propeller: [[5, 2, 'r'], [6, 2, 'b'], [5, 1, 'k'], [6, 1, 'k'], [3, 0, 'r'], [4, 0, 'r'], [5, 0, 'k'], [6, 0, 'k'], [7, 0, 'b'], [8, 0, 'b']],
  bunny: [[4, 0, 'w'], [4, 1, 'w'], [4, 2, 'w'], [7, 0, 'w'], [7, 1, 'w'], [7, 2, 'w'], [4, 1, 'p'], [7, 1, 'p']],
  pirate: [[2, 2, 'k'], [3, 2, 'k'], [4, 2, 'k'], [5, 2, 'k'], [6, 2, 'k'], [7, 2, 'k'], [8, 2, 'k'], [9, 2, 'k'], [4, 1, 'k'], [5, 1, 'w'], [6, 1, 'k'], [7, 1, 'k'], [5, 0, 'k'], [6, 0, 'k']],
  antenna: [[6, 2, 'k'], [7, 1, 'k'], [8, 0, 'L'], [9, 0, 'L'], [8, 1, 'L']],
};

const FIXED = {
  H: '#c9a14a', G: '#9fe3ff', k: '#1a1a2e', F: '#2b2b3a', g: '#8a99a8', y: '#ffd23f', r: '#e63946',
  w: '#f1f1f1', b: '#3a86ff', p: '#ffafcc', L: '#fff79a',
};

function shade(hex, amt) {
  const n = parseInt(hex.slice(1), 16);
  const c = (v) => Math.max(0, Math.min(255, Math.round(v + amt)));
  return `rgb(${c(n >> 16)},${c((n >> 8) & 255)},${c(n & 255)})`;
}

export const DIVER_W = 12;
export const DIVER_H = 16;

// Draws a diver with its top-left at (x, y); s = pixel size.
export function drawDiver(ctx, x, y, s, colorId, helmet, opts = {}) {
  const c = colorById(colorId) || { hex: '#cccccc', stripe: false };
  const suit = c.hex;
  const band = c.stripe ? (c.id.startsWith('white') ? '#222' : '#ffffff') : shade(c.hex, -40);
  ctx.save();
  if (opts.alpha != null) ctx.globalAlpha = opts.alpha;
  if (opts.flip) { ctx.translate(x + DIVER_W * s, y); ctx.scale(-1, 1); x = 0; y = 0; }
  const kick = opts.frame ? 1 : 0;
  for (let r = 0; r < DIVER.length; r++) {
    const row = DIVER[r];
    for (let col = 0; col < row.length; col++) {
      let ch = row[col];
      if (ch === '.') continue;
      let fill;
      if (ch === 'S') fill = c.stripe && TANK_ROWS.includes(r) && (col % 2 === 0) ? band : suit;
      else if (ch === 'T') fill = band;
      else fill = FIXED[ch];
      let yy = r;
      if (ch === 'F' && kick && col > 5) yy -= 1;
      ctx.fillStyle = fill;
      ctx.fillRect(x + col * s, y + yy * s, s, s);
    }
  }
  for (const [cx, cy, ch] of HATS[helmet] || []) {
    ctx.fillStyle = FIXED[ch];
    ctx.fillRect(x + cx * s, y + cy * s, s, s);
  }
  ctx.restore();
}

// Small pixel fish. dir = 1 faces right.
export function drawFish(ctx, x, y, s, color, dir = 1, eye = '#000') {
  const g = ['..XX..X', '.XXXXXX', 'XeXXXX.', '.XXXXXX', '..XX..X'];
  for (let r = 0; r < g.length; r++) for (let c = 0; c < g[r].length; c++) {
    const ch = g[r][c]; if (ch === '.') continue;
    const cc = dir > 0 ? 6 - c : c;
    ctx.fillStyle = ch === 'e' ? eye : color;
    ctx.fillRect(x + cc * s, y + r * s, s, s);
  }
}

export function drawGrid(ctx, grid, palette, x, y, s, flip = false) {
  const w = grid[0].length;
  for (let r = 0; r < grid.length; r++) for (let c = 0; c < w; c++) {
    const ch = grid[r][c]; if (ch === '.' || !palette[ch]) continue;
    ctx.fillStyle = palette[ch];
    ctx.fillRect(x + (flip ? w - 1 - c : c) * s, y + r * s, s, s);
  }
}

// Renders a diver to a data URL (for the phone UI / board icons).
const iconCache = new Map();
export function diverIcon(colorId, helmet, s = 4) {
  const key = colorId + '|' + helmet + '|' + s;
  if (iconCache.has(key)) return iconCache.get(key);
  const cv = document.createElement('canvas');
  cv.width = DIVER_W * s; cv.height = DIVER_H * s;
  drawDiver(cv.getContext('2d'), 0, 0, s, colorId, helmet);
  const url = cv.toDataURL();
  iconCache.set(key, url);
  return url;
}
