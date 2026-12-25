import QRCode from 'qrcode';
import { openHost } from '../net/index.js';
import { createGame, apply, publicView, privateView, serialize, deserialize } from '../core/game.js';
import { TIER_LABEL, APPEAL_CHOICES } from '../core/scoring.js';
import { colorById } from '../core/colors.js';
import { diverIcon } from '../shared/sprites.js';
import { Ocean } from './ocean.js';
import { unlockAudio, sfx, playSong, stopSong, toggleMusic } from './audio.js';

const $ = (id) => document.getElementById(id);
const CATEGORIES = [
  ['bible', 'BIBLE'], ['general', 'GENERAL KNOWLEDGE'], ['sports', 'SPORTS'], ['lotr', 'LORD OF THE RINGS'], ['disney', 'DISNEY PARKS'], ['ferndale', 'FERNDALE, WA'],
  ['disneymovies', 'DISNEY MOVIES'], ['christmas', 'CHRISTMAS MOVIES'], ['marvel', 'MARVEL MOVIES'],
  ['sports8090', '80s & 90s SPORTS'], ['music8090', '80s & 90s MUSIC'], ['canada', 'CANADA'],
  ['ushistory', 'US HISTORY'], ['cahistory', 'CANADIAN HISTORY'],
  ['ragnarok', 'THOR: RAGNAROK'], ['fifties', 'THE 50s'],
];
const SAVE_KEY = 'deepspot-host';
const HISTORY_KEY = 'deepspot-history';
const params = new URLSearchParams(location.search);

let net; let state; let categories = {};
let pub = null; let prevPub = null;
let lastPublicJson = ''; const lastPrivateJson = {};
let category = null;
let reveal = null; // running reveal sequence
const ocean = new Ocean($('ocean'));

// ---------------- boot / hatch ----------------
function roomCode() {
  const A = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
  return Array.from({ length: 4 }, () => A[Math.floor(Math.random() * A.length)]).join('');
}

async function loadContent() {
  const out = {};
  await Promise.all(CATEGORIES.map(async ([id]) => {
    try { const r = await fetch(`content/${id}.json`); if (r.ok) out[id] = await r.json(); } catch { /* missing */ }
  }));
  return out;
}

function savedGame() {
  try {
    const s = JSON.parse(localStorage.getItem(SAVE_KEY) || 'null');
    if (s && Date.now() - s.savedAt < 6 * 3600_000) return s;
  } catch { /* ignore */ }
  return null;
}

async function boot(resume) {
  $('hatch-msg').textContent = 'Opening the hatch...';
  unlockAudio();
  categories = await loadContent();
  const saved = resume ? savedGame() : null;
  let code = saved?.code || roomCode();
  for (let attempt = 0; attempt < 5; attempt++) {
    try { net = await openHost(code); break; } catch (e) {
      if (String(e.message).includes('room_taken') && !saved) { code = roomCode(); continue; }
      $('hatch-msg').textContent = "Couldn't connect to the game server. Check the internet, then refresh. (" + e.message + ')';
      return;
    }
  }
  if (!net) { $('hatch-msg').textContent = "Couldn't open a room. Refresh and try again."; return; }
  state = saved ? deserialize(saved.state, categories) : createGame({ code, categories });
  // Long-term memory of which prompts were played when, so new nights get fresh ones.
  try { state.history = { ...JSON.parse(localStorage.getItem(HISTORY_KEY) || '{}'), ...(state.history || {}) }; } catch { state.history ||= {}; }
  if (saved) for (const p of Object.values(state.players)) p.online = false;
  net.onIntent((pid, intent) => {
    if (!intent || !['join', 'answer', 'appeal'].includes(intent.type)) return;
    dispatch({ ...intent, pid });
  });
  net.onPresence((pid, online) => dispatch({ type: 'connected', pid, online }));
  $('hatch').remove();
  await setupLobby(code);
  setInterval(() => dispatch({ type: 'tick' }, true), 250);
  setInterval(clockTick, 200);
  dispatch({ type: 'noop' });
}

$('hatch-go').onclick = () => boot(false);
if (savedGame()) {
  const s = savedGame();
  $('hatch-resume').textContent = `RESUME ROOM ${s.code}`;
  $('hatch-resume').classList.remove('hidden');
  $('hatch-resume').onclick = () => boot(true);
}

// ---------------- state plumbing ----------------
function dispatch(action, quiet = false) {
  if (!state) return;
  apply(state, action, net.now());
  const view = publicView(state, net.now());
  const json = JSON.stringify(view);
  if (json === lastPublicJson && quiet) return;
  if (json !== lastPublicJson) {
    lastPublicJson = json;
    net.publish(view);
    localStorage.setItem(SAVE_KEY, JSON.stringify({ code: state.code, state: serialize(state), savedAt: Date.now() }));
    localStorage.setItem(HISTORY_KEY, JSON.stringify(state.history || {}));
  }
  const pids = new Set([...Object.keys(state.players), ...Object.keys(state.rejected)]);
  for (const pid of pids) {
    const pj = JSON.stringify(privateView(state, pid));
    if (pj !== lastPrivateJson[pid]) { lastPrivateJson[pid] = pj; net.sendPrivate(pid, JSON.parse(pj)); }
  }
  prevPub = pub; pub = view;
  onUpdate();
}
window.__deepspot = { dispatch: (a) => dispatch(a), get state() { return state; } };

// ---------------- lobby ----------------
async function setupLobby(code) {
  const base = location.href.replace(/[^/]*$/, '');
  const netParam = params.get('net') ? `&net=${params.get('net')}` : '';
  const url = `${base}play.html?room=${code}${netParam}`;
  $('qr').src = await QRCode.toDataURL(url, { margin: 1, scale: 8, color: { dark: '#0b1d33', light: '#ffffff' } });
  $('join-url').textContent = url.replace(/^https?:\/\//, '');
  $('room-code').textContent = code;
  $('cats').innerHTML = '';
  for (const [id, label] of CATEGORIES) {
    const b = document.createElement('button');
    b.className = 'cat';
    b.textContent = label;
    b.dataset.id = id;
    b.disabled = !categories[id];
    if (!categories[id]) b.title = 'Content not loaded';
    b.onclick = () => { category = id; sfx.bloop(); renderLobby(); };
    $('cats').appendChild(b);
  }
  $('start').onclick = () => {
    if (!category) return;
    sfx.splash();
    dispatch({ type: 'start', category });
  };
  $('again').onclick = () => dispatch({ type: 'newGame' });
}

function renderLobby() {
  const active = pub.players.filter((p) => !p.waiting);
  $('count').textContent = `${active.length} / 20 DIVERS ABOARD`;
  document.querySelectorAll('.cat').forEach((b) => b.classList.toggle('sel', b.dataset.id === category));
  $('start').disabled = !category || active.length === 0;
  $('lobby-msg').textContent = !active.length ? 'Waiting for divers to join...' : !category ? 'Pick a category to start' : '';
}

// ---------------- main update ----------------
let lastPhase = null; let lastRoundKey = '';
function onUpdate() {
  const phaseChanged = pub.phase !== lastPhase;
  const roundKey = pub.round + ':' + pub.startsAt;
  ocean.setPlayers(pub.players.filter((p) => !p.waiting));
  // joins
  if (prevPub) {
    const before = new Set(prevPub.players.map((p) => p.pid));
    for (const p of pub.players) if (!before.has(p.pid)) sfx.join();
  }
  $('pausedOverlay').classList.toggle('hidden', !pub.paused);

  if (pub.phase === 'lobby') {
    if (phaseChanged) {
      cancelReveal();
      ocean.setMode('lobby'); ocean.clearMarks();
      $('stage').classList.remove('full');
      $('lobby').classList.remove('hidden'); $('board').classList.add('hidden');
      $('finale-ui').classList.add('hidden');
      setTop('', 'Waiting for divers...', '');
      playSong('lobby');
    }
    ocean.syncDepths(pub.players);
    renderLobby();
  } else {
    $('lobby').classList.add('hidden');
  }

  if (pub.phase === 'prompt') {
    if (phaseChanged || roundKey !== lastRoundKey) {
      cancelReveal();
      ocean.setMode('game'); ocean.clearMarks();
      ocean.syncDepths(pub.players);
      $('board').classList.remove('hidden');
      $('stage').classList.remove('full');
      setTop(`PROMPT ${pub.round + 1} OF ${pub.rounds} · ${catLabel()}`, pub.prompt?.text || '', pub.prompt?.note || '', true);
      buildBoard('prompt');
      playSong('think');
      if (pub.repeats && pub.round === 0) toast('Heads up: this category has run out of new prompts, so some repeat.');
      if (lastPhase === 'lobby') pub.players.forEach((p) => ocean.splash(p.pid));
    }
    // lock-in pings
    if (prevPub && prevPub.phase === 'prompt') {
      for (const p of pub.players) {
        const was = prevPub.players.find((q) => q.pid === p.pid);
        if (p.locked && was && !was.locked) { sfx.bloop(); ocean.bounce(p.pid); ocean.setMark(p.pid, '!'); }
      }
    }
    buildBoard('prompt');
  }

  if (pub.phase === 'reveal' && (phaseChanged || reveal?.seq !== pub.seq)) startReveal();
  if (pub.phase === 'appeals') renderAppeals(); else $('appeals').classList.add('hidden');
  if (pub.phase === 'finale' && phaseChanged) startFinale();
  updateHostbar();
  lastPhase = pub.phase; lastRoundKey = roundKey;
}

function catLabel() { return (CATEGORIES.find(([id]) => id === pub.category) || [0, ''])[1]; }

function setTop(round, prompt, note, pop = false) {
  $('round').textContent = round;
  $('prompt').textContent = prompt;
  $('note').textContent = note;
  fitPrompt();
  if (pop) { $('prompt').classList.remove('pop'); void $('prompt').offsetWidth; $('prompt').classList.add('pop'); }
}

// Shrink long answers on the board until they fit on one line (ellipsis only as a last resort).
function fitAnswer(ans) {
  ans.style.fontSize = '';
  let size = 1;
  while (ans.scrollWidth > ans.clientWidth + 1 && size > 0.5) { size -= 0.05; ans.style.fontSize = size.toFixed(2) + 'em'; }
}
new MutationObserver((muts) => {
  const seen = new Set();
  for (const m of muts) {
    const node = m.target.nodeType === 3 ? m.target.parentElement : m.target;
    const ans = node?.closest?.('.ans');
    if (ans && !seen.has(ans)) { seen.add(ans); fitAnswer(ans); }
  }
}).observe($('board'), { subtree: true, childList: true, characterData: true });
addEventListener('resize', () => document.querySelectorAll('#board .ans').forEach(fitAnswer));

// Shrink long prompts (and their notes) until everything fits in the top bar.
function fitPrompt() {
  const area = $('prompt-area'); const pr = $('prompt'); const nt = $('note');
  let size = 2.3; let noteSize = 0.9;
  pr.style.fontSize = size + 'vw'; nt.style.fontSize = noteSize + 'vw';
  while (area.scrollHeight > area.clientHeight + 1 && size > 1.1) {
    size -= 0.1; pr.style.fontSize = size.toFixed(2) + 'vw';
    if (size < 1.7 && noteSize > 0.65) { noteSize -= 0.05; nt.style.fontSize = noteSize.toFixed(2) + 'vw'; }
  }
}
addEventListener('resize', () => { if (pub) fitPrompt(); });

let lastSecond = -1;
function clockTick() {
  if (!pub) return;
  const el = $('clock-num'); const bar = $('clock-bar').firstElementChild;
  if (pub.phase !== 'prompt') { el.textContent = ''; bar.style.width = '0%'; el.classList.remove('low'); return; }
  const now = net.now();
  if (!pub.paused && now < pub.startsAt) {
    const s = Math.ceil((pub.startsAt - now) / 1000);
    el.textContent = 'GET READY'; el.style.fontSize = '1.4vw'; bar.style.width = '100%';
    if (s !== lastSecond) { lastSecond = s; sfx.tick(); }
    return;
  }
  el.style.fontSize = '';
  const left = pub.paused ? pub.pausedLeft : Math.max(0, pub.endsAt - now);
  const s = Math.ceil(left / 1000);
  el.textContent = s;
  el.classList.toggle('low', s <= 5);
  bar.style.width = (left / (pub.endsAt - pub.startsAt) * 100) + '%';
  bar.style.background = s <= 8 ? '#ff4d4d' : '#46d369';
  if (s !== lastSecond && !pub.paused) {
    lastSecond = s;
    if (s <= 5 && s > 0) sfx.tick();
    if (s === 10) playSong('think', 1.5);
  }
}

// ---------------- board ----------------
const rowEls = new Map();
let boardOrder = [];
const shownTotals = {};
function rowHeight(n) { return Math.min(80, Math.floor(($('board').clientHeight || 600) / Math.max(n, 6))); }

function buildBoard(mode) {
  const board = $('board');
  const players = pub.players.filter((p) => !p.waiting);
  const ids = new Set(players.map((p) => p.pid));
  for (const [pid, el] of rowEls) if (!ids.has(pid)) { el.remove(); rowEls.delete(pid); }
  if (mode === 'prompt' || !boardOrder.length) {
    boardOrder = players.slice().sort((a, b) => b.depth - a.depth).map((p) => p.pid);
  }
  boardOrder = boardOrder.filter((id) => ids.has(id));
  for (const p of players) if (!boardOrder.includes(p.pid)) boardOrder.push(p.pid);
  const rh = rowHeight(players.length);
  board.style.setProperty('--rh', rh + 'px');
  board.style.setProperty('--fs', Math.max(10, Math.min(20, Math.floor(rh * 0.32))) + 'px');
  const leader = Math.max(...players.map((p) => p.depth));
  for (const p of players) {
    let el = rowEls.get(p.pid);
    if (!el) {
      el = document.createElement('div');
      el.className = 'row';
      el.innerHTML = '<img alt=""><div class="who"><span class="nm"></span><span class="ans"></span></div><span class="pts"></span><span class="tot"></span>';
      board.appendChild(el);
      rowEls.set(p.pid, el);
    }
    el.querySelector('img').src = diverIcon(p.color, p.helmet, 3);
    const nm = el.querySelector('.nm');
    nm.textContent = p.name; nm.style.color = colorById(p.color)?.hex;
    el.classList.toggle('off', !p.online);
    if (mode === 'prompt') {
      shownTotals[p.pid] = p.depth;
      const ans = el.querySelector('.ans');
      ans.className = 'ans ' + (p.locked ? 'locked' : 'wait');
      ans.textContent = p.locked ? 'LOCKED IN!' : (p.online ? 'thinking...' : 'away');
      el.querySelector('.pts').innerHTML = '';
      el.classList.remove('gold');
    }
    el.querySelector('.tot').textContent = (shownTotals[p.pid] ?? p.depth) + 'm';
    el.classList.toggle('lead', mode === 'prompt' && p.depth === leader && leader > 0);
  }
  layoutRows(rh);
}

function layoutRows(rh) {
  boardOrder.forEach((pid, i) => { const el = rowEls.get(pid); if (el) el.style.top = (i * rh) + 'px'; });
}

function pointsHtml(r) {
  if (!r) return '';
  if (r.tier === 'appeal') return `<span class="t-appeal">+${r.base} APPEAL</span>` + (r.dup ? '<span class="dupe">-10</span>' : '');
  if (!r.tier) return '<span class="t-zero">0</span>';
  return `<span class="t-${r.tier}">+${r.base}</span>` + (r.dup ? '<span class="dupe">-10</span>' : '');
}

// ---------------- reveal: the money moment ----------------
function cancelReveal() {
  if (reveal) { reveal.timers.forEach(clearTimeout); reveal = null; }
  $('banner').classList.add('hidden');
}

function startReveal() {
  cancelReveal();
  const seq = pub.seq;
  const results = pub.results || {};
  const players = pub.players.filter((p) => !p.waiting);
  const R = { seq, timers: [], done: false };
  reveal = R;
  const at = (ms, fn) => R.timers.push(setTimeout(() => { if (reveal === R) fn(); }, ms));
  const late = pub.round >= 5;
  const tierStep = late ? 650 : 1000;
  const prevTotals = Object.fromEntries(players.map((p) => [p.pid, shownTotals[p.pid] ?? (p.depth - (results[p.pid]?.total || 0))]));
  stopSong();
  ocean.clearMarks();

  // 0.0s: buzzer + drumroll + growing shake
  sfx.buzzer();
  at(300, () => sfx.drumroll(1.2));
  for (let i = 0; i < 12; i++) at(300 + i * 100, () => { ocean.shake = 1 + i * 0.6; document.body.style.transform = `translate(${(Math.random() - .5) * i * .6}px, ${(Math.random() - .5) * i * .6}px)`; });
  at(1500, () => { document.body.style.transform = ''; });

  // 1.5s: every answer slams onto the board
  at(1500, () => {
    sfx.whoosh();
    for (const p of players) {
      const el = rowEls.get(p.pid); if (!el) continue;
      const r = results[p.pid];
      const ans = el.querySelector('.ans');
      ans.className = 'ans slam';
      ans.textContent = r?.text ? r.text : (r?.typed ? `"${r.typed}" X` : '(no answer)');
      if (!r?.text) ans.style.color = '#778'; else ans.style.color = '';
    }
  });

  // 2.5s+: points revealed tier by tier, cheapest first
  const tiers = [['zero', (r) => !r?.tier], ['common', (r) => r?.tier === 'common'], ['okay', (r) => r?.tier === 'okay'], ['rare', (r) => r?.tier === 'rare'], ['superRare', (r) => r?.tier === 'superRare']];
  let t = 2500;
  tiers.forEach(([name, test], level) => {
    const who = players.filter((p) => test(results[p.pid]));
    if (!who.length) return;
    at(t, () => {
      if (name === 'zero') sfx.sad();
      else if (name === 'superRare') { sfx.fanfare(); ocean.flash = 0.8; ocean.shake = 6; }
      else sfx.tier(level - 1);
      for (const p of who) {
        const el = rowEls.get(p.pid); if (!el) continue;
        const r = results[p.pid];
        el.querySelector('.pts').innerHTML = name === 'zero' ? '<span class="t-zero">0</span>' : `<span class="t-${name}">+${r.base}</span>`;
        if (name === 'superRare') el.classList.add('gold');
        if (name !== 'zero') ocean.pop(p.pid, `+${r.base}`, name === 'superRare' ? '#ffd23f' : name === 'rare' ? '#c77dff' : name === 'okay' ? '#56b4e9' : '#ffffff', name === 'superRare');
      }
    });
    t += name === 'superRare' ? tierStep + 500 : tierStep;
  });

  // duplicates get stamped
  const dupes = players.filter((p) => results[p.pid]?.dup);
  if (dupes.length) {
    at(t, () => {
      sfx.clang();
      for (const p of dupes) {
        const el = rowEls.get(p.pid); if (!el) continue;
        el.querySelector('.pts').innerHTML = pointsHtml(results[p.pid]);
        ocean.pop(p.pid, '-10 SAME', '#ff4d4d');
      }
    });
    t += 900;
  }

  // plunge!
  at(t, () => {
    sfx.whistle(2.2); sfx.splash();
    for (const p of players) ocean.plunge(p.pid, p.depth, 2.2 + Math.min(1.2, (results[p.pid]?.total || 0) / 100));
  });
  t += 2600;

  // board re-sorts with new totals
  at(t, () => {
    sfx.shuffle();
    for (const p of players) {
      shownTotals[p.pid] = p.depth;
      const el = rowEls.get(p.pid); if (el) el.querySelector('.tot').textContent = p.depth + 'm';
    }
    boardOrder = players.slice().sort((a, b) => b.depth - a.depth).map((p) => p.pid);
    layoutRows(rowHeight(players.length));
  });
  t += 900;

  // banner: new leader or biggest dive
  const before = Object.entries(prevTotals).sort((a, b) => b[1] - a[1]);
  const after = players.slice().sort((a, b) => b.depth - a.depth);
  const oldLeader = before[0]?.[1] > 0 ? before[0][0] : null;
  const newLeader = after[0];
  let bannerText = null;
  if (newLeader && newLeader.depth > 0 && newLeader.pid !== oldLeader && (after[1]?.depth ?? -1) !== newLeader.depth) {
    bannerText = `NEW LEADER!<small>${esc(newLeader.name)} · ${newLeader.depth} m</small>`;
  } else {
    const best = players.slice().sort((a, b) => (results[b.pid]?.total || 0) - (results[a.pid]?.total || 0))[0];
    const tot = results[best?.pid]?.total || 0;
    if (tot >= 60) bannerText = `DEEP CUT!<small>${esc(best.name)}: "${esc(results[best.pid].text)}" +${tot}</small>`;
    else if (tot === 0) bannerText = 'NOBODY SCORED!<small>The deep stays dark...</small>';
  }
  if (bannerText) {
    at(t, () => { sfx.banner(); showBanner(bannerText); });
    at(t + 2300, () => $('banner').classList.add('hidden'));
    t += 2500;
  }

  // the giant thing in the deep, once a game
  if (pub.round === pub.creatureRound) {
    at(t, () => { sfx.rumble(6); ocean.startCreature(); });
    t += 7000;
  }
  at(t, () => { R.done = true; dispatch({ type: 'endReveal' }); });
}

function skipReveal() {
  if (!reveal || pub.phase !== 'reveal') return;
  const players = pub.players.filter((p) => !p.waiting);
  cancelReveal();
  document.body.style.transform = '';
  for (const p of players) {
    shownTotals[p.pid] = p.depth;
    const el = rowEls.get(p.pid);
    const r = pub.results?.[p.pid];
    if (el) {
      el.querySelector('.ans').textContent = r?.text || (r?.typed ? `"${r.typed}" X` : '(no answer)');
      el.querySelector('.pts').innerHTML = pointsHtml(r);
      el.querySelector('.tot').textContent = p.depth + 'm';
    }
    ocean.plunge(p.pid, p.depth, 0.6);
  }
  boardOrder = players.slice().sort((a, b) => b.depth - a.depth).map((p) => p.pid);
  layoutRows(rowHeight(players.length));
  dispatch({ type: 'endReveal' });
}

function showBanner(html) {
  const b = $('banner');
  b.innerHTML = html;
  b.classList.remove('hidden');
  b.style.animation = 'none'; void b.offsetWidth; b.style.animation = '';
}

// ---------------- appeals ----------------
let undo = null; let autoNext = null; let autoNextKey = '';
const handled = new Set();
function renderAppeals() {
  const box = $('appeals');
  const list = pub.appeals;
  box.classList.toggle('hidden', false);
  const left = Math.max(0, Math.ceil((pub.appealsEndsAt - net.now()) / 1000));
  $('ap-timer').textContent = list.some((a) => a.status === 'pending') ? '' : `· closing in ${left}s`;
  if (!list.length) {
    $('ap-list').innerHTML = '<div class="ap-item"><div class="who">Got a red X? Tap APPEAL on your phone!</div></div>';
  } else {
    $('ap-list').innerHTML = '';
    for (const a of list) {
      const p = pub.players.find((x) => x.pid === a.pid); if (!p) continue;
      const row = document.createElement('div');
      row.className = 'ap-item' + (a.status !== 'pending' ? ' done' : '');
      row.innerHTML = `<img src="${diverIcon(p.color, p.helmet, 2)}" alt=""><div class="who">${esc(p.name)} says <b>"${esc(a.text)}"</b> should count</div>`;
      if (a.status === 'pending') {
        const btns = document.createElement('div'); btns.className = 'ap-btns';
        for (const [i, pts] of APPEAL_CHOICES.entries()) {
          const y = document.createElement('button'); y.className = 'ap-yes'; y.textContent = '+' + pts;
          y.title = `Approve for ${pts} (key ${i + 1})`;
          y.onclick = () => verdict(a.pid, pts);
          btns.append(y);
        }
        const n = document.createElement('button'); n.className = 'ap-no'; n.textContent = 'NO';
        n.title = 'Deny (key N)';
        n.onclick = () => verdict(a.pid, 0);
        btns.append(n);
        row.append(btns);
      } else {
        const s = document.createElement('div');
        s.textContent = a.status === 'yes' ? `APPROVED +${a.points}` : 'DENIED';
        s.style.color = a.status === 'yes' ? '#46d369' : '#ff6b6b';
        row.append(s);
      }
      $('ap-list').appendChild(row);
    }
  }
  for (const a of list) if (!handled.has(pub.seq + a.pid) && a.status === 'pending') { handled.add(pub.seq + a.pid); sfx.appeal(); }
  // auto-advance shortly after every filed appeal is ruled on
  const allRuled = list.length && list.every((a) => a.status !== 'pending');
  const key = allRuled ? pub.seq + ':' + list.map((a) => a.pid + a.status).join(',') : '';
  if (key !== autoNextKey) {
    clearTimeout(autoNext);
    autoNextKey = key;
    if (allRuled) autoNext = setTimeout(() => dispatch({ type: 'next' }), 3500);
  }
}
setInterval(() => { if (pub?.phase === 'appeals') renderAppeals(); }, 500);

function verdict(pid, points) {
  const yes = points > 0;
  const p = pub.players.find((x) => x.pid === pid);
  dispatch({ type: 'verdict', pid, yes, points });
  if (yes) {
    sfx.approve();
    const r = pub.results?.[pid];
    ocean.pop(pid, `+${r?.total ?? points} APPEAL`, '#46d369');
    ocean.plunge(pid, pub.players.find((x) => x.pid === pid)?.depth ?? 0, 1.4);
    const el = rowEls.get(pid);
    if (el) { el.querySelector('.ans').textContent = r?.text || ''; el.querySelector('.ans').style.color = ''; el.querySelector('.pts').innerHTML = pointsHtml(r); }
  } else sfx.deny();
  // keep board totals and dupe stamps in sync (an approval can create an appeal dupe)
  for (const q of pub.players) {
    shownTotals[q.pid] = q.depth;
    const el = rowEls.get(q.pid);
    if (el) { el.querySelector('.tot').textContent = q.depth + 'm'; if (pub.results?.[q.pid]?.tier === 'appeal') el.querySelector('.pts').innerHTML = pointsHtml(pub.results[q.pid]); }
    if (q.pid !== pid) ocean.plunge(q.pid, q.depth, 0.8);
  }
  clearTimeout(undo?.timer);
  undo = { pid, timer: setTimeout(() => { undo = null; $('toast').classList.add('hidden'); }, 3000) };
  toast(`${yes ? 'Approved +' + points : 'Denied'} ${p?.name || ''} · press U to undo`, 3000);
}

function undoVerdict() {
  if (!undo) return;
  dispatch({ type: 'undoVerdict', pid: undo.pid });
  for (const q of pub.players) { shownTotals[q.pid] = q.depth; ocean.plunge(q.pid, q.depth, 0.8); const el = rowEls.get(q.pid); if (el) { el.querySelector('.tot').textContent = q.depth + 'm'; el.querySelector('.pts').innerHTML = pointsHtml(pub.results?.[q.pid]); } }
  clearTimeout(undo.timer); undo = null;
  toast('Undone', 1200);
}

let toastTimer;
function toast(msg, ms = 4000) {
  $('toast').textContent = msg;
  $('toast').classList.remove('hidden');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => $('toast').classList.add('hidden'), ms);
}

// ---------------- finale ----------------
function startFinale() {
  cancelReveal();
  const players = pub.players.filter((p) => !p.waiting);
  $('board').classList.add('hidden');
  $('stage').classList.add('full');
  setTop('', 'THE FINAL DIVE', 'Who went the deepest?');
  requestAnimationFrame(() => {
    ocean.resize();
    ocean.startFinale(players);
    playSong('deep');
    const f = ocean.finaleState();
    const panMs = (1 + 3 + Math.min(7, f.maxDepth / 70)) * 1000;
    const best = Math.max(0, ...players.map((p) => p.depth));
    const winners = players.filter((p) => p.depth === best);
    setTimeout(() => {
      sfx.drumroll(1.0);
      setTimeout(() => {
        ocean.dropChest(() => {
          sfx.clang();
          setTimeout(() => {
            ocean.openChest(); stopSong(); sfx.fanfare(); ocean.flash = 1;
            let k = 0;
            const fw = setInterval(() => { ocean.fireworks(null, null, 2); sfx.firework(); if (++k > 14) clearInterval(fw); }, 350);
            setTimeout(() => playSong('finale'), 1500);
            const names = winners.map((w) => esc(w.name)).join(' & ');
            $('winner-text').innerHTML = `${winners.length > 1 ? 'TIE! ' : ''}${names} ${winners.length > 1 ? 'WIN' : 'WINS'}!<small>${best} m deep${best >= 700 ? ' · PERFECT DIVE!' : ''}</small>`;
            $('finale-ui').classList.remove('hidden');
          }, 500);
        });
      }, 1000);
    }, panMs);
  });
}

// ---------------- host controls ----------------
let hideTimer;
addEventListener('mousemove', () => {
  $('hostbar').classList.add('show');
  clearTimeout(hideTimer);
  hideTimer = setTimeout(() => $('hostbar').classList.remove('show'), 3000);
});

function updateHostbar() {
  if (!pub) return;
  $('h-pause').textContent = pub.paused ? 'RESUME' : 'PAUSE';
  $('h-pause').disabled = pub.phase !== 'prompt';
  $('h-skip').disabled = pub.phase !== 'prompt';
  $('h-next').disabled = !['reveal', 'appeals'].includes(pub.phase);
}

function togglePause() { if (pub?.phase === 'prompt') dispatch({ type: pub.paused ? 'resume' : 'pause' }); }
function next() {
  if (pub?.phase === 'reveal') skipReveal();
  else if (pub?.phase === 'appeals') {
    if (pub.appeals.some((a) => a.status === 'pending')) toast('Rule on the appeals first (Y / N)');
    else dispatch({ type: 'next' });
  }
}

function holdButton(btn, ms, fn) {
  let start = 0; let raf;
  const step = () => {
    const k = Math.min(1, (performance.now() - start) / ms);
    btn.style.setProperty('--hold', (k * 100) + '%');
    if (k >= 1) { stop(); fn(); return; }
    raf = requestAnimationFrame(step);
  };
  const stop = () => { cancelAnimationFrame(raf); btn.style.setProperty('--hold', '0%'); start = 0; };
  btn.addEventListener('pointerdown', () => { if (btn.disabled) return; start = performance.now(); raf = requestAnimationFrame(step); });
  ['pointerup', 'pointerleave'].forEach((ev) => btn.addEventListener(ev, stop));
}

$('h-pause').onclick = togglePause;
$('h-next').onclick = next;
holdButton($('h-skip'), 1000, () => { dispatch({ type: 'skip' }); toast('New prompt!'); });
$('h-music').onclick = () => toast(toggleMusic() ? 'Music on' : 'Music off', 1200);
holdButton($('h-new'), 1500, () => { localStorage.removeItem(SAVE_KEY); location.reload(); });
$('h-kick').onclick = openKick;
$('kp-close').onclick = () => $('kick-picker').classList.add('hidden');

function openKick() {
  if (!pub) return;
  const list = $('kp-list');
  list.innerHTML = '';
  for (const p of pub.players) {
    const b = document.createElement('button');
    b.className = 'hold';
    b.textContent = p.name;
    holdButton(b, 1000, () => { dispatch({ type: 'kick', pid: p.pid }); toast(`${p.name} was removed`); $('kick-picker').classList.add('hidden'); });
    list.appendChild(b);
  }
  $('kick-picker').classList.remove('hidden');
}

addEventListener('keydown', (e) => {
  if (!pub || e.target.tagName === 'INPUT') return;
  const k = e.key.toLowerCase();
  if (k === 'p') togglePause();
  else if (k === ' ') { e.preventDefault(); next(); }
  else if (k === 'm') $('h-music').click();
  else if (k === 'k') openKick();
  else if (k === 'u') undoVerdict();
  else if (('1234'.includes(k) || k === 'n') && k && pub.phase === 'appeals') {
    const a = pub.appeals.find((x) => x.status === 'pending');
    if (a) verdict(a.pid, k === 'n' ? 0 : APPEAL_CHOICES['1234'.indexOf(k)]);
  } else if (k === 'y' && pub.phase === 'appeals') toast('Press 1-4 to approve for 10 / 30 / 60 / 100, or N to deny'); else if (k === 's') toast('Hold the SKIP PROMPT button for 1 second to skip');
});

function esc(s) { return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }

if (params.get('autostart') === '1') boot(false);
