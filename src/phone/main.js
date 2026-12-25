import { openPlayer, roomExists } from '../net/index.js';
import { COLORS, HELMETS } from '../core/colors.js';
import { diverIcon } from '../shared/sprites.js';
import { TIER_LABEL } from '../core/scoring.js';

const $ = (id) => document.getElementById(id);
const REVEAL_HOLD_MS = 8000;
const params = new URLSearchParams(location.search);
let code = (params.get('room') || '').toUpperCase();
let net = null;
let pub = null;
let priv = null;
let choice = { name: localStorage.getItem('ds-name') || '', color: null, helmet: 'brass' };
let joinSent = false;
let lastFeedbackN = 0;
let roundKey = '';
const revealSeen = {};

function show(id) {
  document.querySelectorAll('.screen').forEach((s) => s.classList.toggle('hidden', s.id !== id));
}

// ---------- room code ----------
async function enterCode(c) {
  c = c.toUpperCase().replace(/[^A-Z]/g, '');
  if (c.length !== 4) { $('code-err').textContent = 'Codes are 4 letters.'; return; }
  $('code-err').textContent = 'Connecting...';
  try {
    if (!(await roomExists(c))) { $('code-err').textContent = 'No room with that code.'; return; }
  } catch { $('code-err').textContent = "Can't connect. Check your internet."; return; }
  code = c;
  params.set('room', c);
  history.replaceState(null, '', '?' + params.toString());
  connect();
}
$('code-go').onclick = () => enterCode($('code-input').value);
$('code-input').addEventListener('keydown', (e) => { if (e.key === 'Enter') enterCode($('code-input').value); });

async function connect() {
  show('s-msg'); $('msg-title').textContent = 'CONNECTING...'; $('msg-body').textContent = '';
  try {
    net = await openPlayer(code);
  } catch (e) {
    $('msg-title').textContent = "CAN'T CONNECT"; $('msg-body').textContent = 'Check your internet and refresh.';
    return;
  }
  net.onPublic((d) => { pub = d; render(); });
  net.onPrivate((d) => { priv = d; render(); });
  buildJoin();
  render();
  setInterval(renderTimer, 200);
}

// ---------- join ----------
function buildJoin() {
  $('name-input').value = choice.name;
  const cg = $('colors');
  cg.innerHTML = '';
  for (const c of COLORS) {
    const b = document.createElement('button');
    b.className = 'swatch' + (c.stripe ? ' striped' : '') + (c.id.startsWith('white') ? ' white' : '');
    b.style.background = c.hex;
    b.dataset.id = c.id;
    b.title = c.label;
    b.setAttribute('aria-label', c.label);
    b.onclick = () => { choice.color = c.id; updateJoin(); };
    cg.appendChild(b);
  }
  const hg = $('helmets');
  hg.innerHTML = '';
  for (const h of HELMETS) {
    const b = document.createElement('button');
    b.className = 'helmet';
    b.dataset.id = h.id;
    b.innerHTML = `<img alt=""><span>${h.label}</span>`;
    b.onclick = () => { choice.helmet = h.id; updateJoin(); };
    hg.appendChild(b);
  }
  updateJoin();
}

function updateJoin() {
  const taken = new Set(pub?.takenColors || []);
  if (choice.color && taken.has(choice.color)) choice.color = null;
  document.querySelectorAll('.swatch').forEach((b) => {
    b.classList.toggle('taken', taken.has(b.dataset.id));
    b.classList.toggle('sel', b.dataset.id === choice.color);
  });
  const previewColor = choice.color || COLORS.find((c) => !taken.has(c.id))?.id || 'gray';
  document.querySelectorAll('.helmet').forEach((b) => {
    b.classList.toggle('sel', b.dataset.id === choice.helmet);
    b.querySelector('img').src = diverIcon(previewColor, b.dataset.id, 3);
  });
  $('preview').src = diverIcon(previewColor, choice.helmet, 6);
}

$('join-go').onclick = () => {
  choice.name = $('name-input').value.trim().slice(0, 10);
  if (!choice.name) { $('join-err').textContent = 'Type your name.'; return; }
  if (!choice.color) { $('join-err').textContent = 'Pick a wetsuit color.'; return; }
  localStorage.setItem('ds-name', choice.name);
  $('join-err').textContent = 'Diving in...';
  joinSent = true;
  net.send({ type: 'join', ...choice });
};

// ---------- answers ----------
$('answer-form').addEventListener('submit', (e) => {
  e.preventDefault();
  const v = $('answer-input').value.trim();
  if (!v || !pub || pub.phase !== 'prompt' || pub.paused) return;
  net.send({ type: 'answer', text: v });
  $('answer-input').focus();
});

$('appeal-go').onclick = () => {
  net.send({ type: 'appeal' });
  $('appeal-go').disabled = true;
};

// ---------- render ----------
const ERRORS = {
  color_taken: 'Someone grabbed that color. Pick another!',
  full: 'This room is full (20 divers).',
  name: 'Type your name.',
  color: 'Pick a wetsuit color.',
};

function me() { return pub?.players.find((p) => p.pid === net?.pid); }

function hud() {
  const m = me();
  $('hud').classList.toggle('hidden', !m);
  if (!m) return;
  $('hud-diver').src = diverIcon(m.color, m.helmet, 2);
  $('hud-name').textContent = m.name;
  const holding = pub.phase === 'reveal' && !revealReady();
  if (!holding) $('hud-depth').textContent = `${m.depth} m`;
}

function revealReady() {
  if (!pub) return false;
  if (pub.phase === 'appeals' || pub.phase === 'finale') return true;
  if (pub.phase !== 'reveal') return false;
  if (!revealSeen[pub.seq]) revealSeen[pub.seq] = Date.now();
  return Date.now() - revealSeen[pub.seq] >= REVEAL_HOLD_MS;
}

function render() {
  if (!net) return;
  if (!pub) { show('s-msg'); $('msg-title').textContent = 'FINDING ROOM...'; $('msg-body').textContent = 'Make sure the TV game is open.'; return; }
  hud();
  if (priv?.error === 'kicked') {
    show('s-msg'); $('msg-title').textContent = 'REMOVED'; $('msg-body').textContent = 'The host removed you from this game.';
    $('hud').classList.add('hidden');
    return;
  }
  if (!priv?.joined) {
    show('s-join');
    updateJoin();
    if (priv?.error && joinSent) $('join-err').textContent = ERRORS[priv.error] || 'Try again.';
    return;
  }
  if (priv.waiting) {
    show('s-wait');
    $('wait-diver').src = diverIcon(me()?.color, me()?.helmet, 8);
    $('wait-title').textContent = 'GAME IN PROGRESS';
    $('wait-msg').innerHTML = "A game is already going.<br>You'll dive in next game!";
    return;
  }
  switch (pub.phase) {
    case 'lobby':
      show('s-wait');
      $('wait-diver').src = diverIcon(me()?.color, me()?.helmet, 8);
      $('wait-title').textContent = "YOU'RE IN!";
      $('wait-msg').innerHTML = 'Look at the TV.<br>Waiting for the host to start.';
      break;
    case 'prompt': renderAnswer(); break;
    case 'reveal': case 'appeals': renderResult(); break;
    case 'finale': renderFinal(); break;
  }
}

function renderAnswer() {
  show('s-answer');
  const key = pub.round + ':' + pub.startsAt;
  if (key !== roundKey) {
    roundKey = key;
    $('answer-input').value = '';
    $('feedback').innerHTML = '';
    lastFeedbackN = 0;
    $('appeal-go').disabled = false;
  }
  $('round-label').textContent = `PROMPT ${pub.round + 1} OF ${pub.rounds}`;
  $('prompt-text').textContent = pub.prompt?.text || '';
  $('prompt-note').textContent = pub.prompt?.note || '';
  $('paused').classList.toggle('hidden', !pub.paused);
  const locked = priv.entry.locked;
  $('locked').classList.toggle('hidden', !locked);
  $('answer-form').classList.toggle('hidden', locked);
  $('first-note').classList.toggle('hidden', locked);
  if (locked) {
    $('locked-name').textContent = priv.entry.lockedName;
    $('feedback').innerHTML = '';
    $('answer-input').blur();
  }
  const fb = priv.entry.feedback;
  if (fb && fb.n !== lastFeedbackN) {
    lastFeedbackN = fb.n;
    if (!fb.ok) {
      $('feedback').innerHTML = `<div class="redx"><span class="x">X</span>"${escapeHtml(fb.text)}" isn't on the list.<br>Try ${fb.n > 1 ? 'again' : 'another'}! (try ${fb.n})</div>`;
      const box = $('s-answer');
      box.classList.remove('shake'); void box.offsetWidth; box.classList.add('shake');
      navigator.vibrate?.(200);
      $('answer-input').select();
    }
  }
  renderTimer();
}

function renderTimer() {
  if (!pub || !net) return;
  if (pub.phase === 'reveal' || pub.phase === 'appeals') { renderResult(); return; }
  if (pub.phase !== 'prompt') return;
  const now = net.now();
  const getReady = !pub.paused && now < pub.startsAt;
  $('getready').classList.toggle('hidden', !getReady);
  const lockedNow = priv?.entry?.locked;
  $('answer-form').classList.toggle('hidden', getReady || !!lockedNow);
  const total = pub.endsAt - pub.startsAt;
  const left = pub.paused ? pub.pausedLeft : Math.max(0, pub.endsAt - now);
  const frac = getReady ? 1 : Math.min(1, left / total);
  $('timer-bar').style.width = (frac * 100).toFixed(1) + '%';
  $('timer-bar').classList.toggle('low', left < 8000);
}

function renderResult() {
  if (!priv?.joined || priv.waiting) return;
  show('s-result');
  const ready = revealReady();
  $('res-watch').classList.toggle('hidden', ready);
  $('res-body').classList.toggle('hidden', !ready);
  hud();
  if (!ready) { $('appeal-box').classList.add('hidden'); $('appeal-status').textContent = ''; $('vote-box').innerHTML = ''; $('vote-box').dataset.html = ''; return; }
  const r = priv.result || { total: 0 };
  $('res-points').textContent = r.total > 0 ? `+${r.total}` : (r.base > 0 ? '+0' : '0');
  const tier = r.tier === 'appeal' ? 'APPEAL WON' : (r.tier ? TIER_LABEL[r.tier] : 'NO ANSWER');
  $('res-tier').textContent = tier + (r.dup ? '  (-10 SAME ANSWER)' : '');
  $('res-answer').textContent = r.text ? `"${r.text}"` : '';
  $('res-depth').textContent = `DEPTH: ${priv.depth} m`;
  $('res-rank').textContent = `RANK: #${priv.rank} of ${pub.players.filter((p) => !p.waiting).length}`;
  $('appeal-box').classList.toggle('hidden', !priv.canAppeal);
  $('appeal-text').textContent = `"${priv.rejectedGuess}"`;
  const ap = priv.appeal;
  const tally = ap?.tally ? ` (${ap.tally.yes} yes, ${ap.tally.no} no)` : '';
  $('appeal-status').textContent = !ap ? '' : ap.status === 'pending' ? 'Appeal sent! Everyone else is voting...'
    : ap.status === 'yes' ? `APPEAL APPROVED! +${ap.points}${tally}` : `Appeal denied${tally}. Better luck next dive!`;
  renderVotes();
}

// Vote on other players' appeals: NO, or YES for 10 / 30 / 60 / 100.
function renderVotes() {
  const box = $('vote-box');
  const list = priv?.votes || [];
  const html = list.map((v) => {
    const head = `<div class="vq"><b>${escapeHtml(v.name)}</b> says <b>"${escapeHtml(v.text)}"</b> should count.</div>`;
    if (v.status !== 'pending') {
      return `<div class="vote">${head}<div class="vdone">${v.status === 'yes' ? `VOTE PASSED: +${v.points}` : 'VOTE FAILED'}</div></div>`;
    }
    const btn = (pts, label, cls = '') => `<button data-t="${escapeHtml(v.target)}" data-p="${pts}" class="${cls}${v.mine === pts ? ' sel' : v.mine !== null ? ' dim' : ''}">${label}</button>`;
    return `<div class="vote">${head}<div class="vq">Yes, it's worth:</div><div class="vbtns">${btn(10, '+10')}${btn(30, '+30')}${btn(60, '+60')}${btn(100, '+100')}${btn(0, 'NO', 'no')}</div>`
      + `<div class="vq" style="margin:8px 0 0">${v.mine === null ? 'Tap how much it\'s worth, or NO.' : 'Vote in! You can change it until time runs out.'}</div></div>`;
  }).join('');
  if (box.dataset.html !== html) { box.innerHTML = html; box.dataset.html = html; }
}
$('vote-box').addEventListener('click', (e) => {
  const b = e.target.closest('button[data-t]');
  if (!b) return;
  net.send({ type: 'vote', target: b.dataset.t, points: Number(b.dataset.p) });
  if (navigator.vibrate) navigator.vibrate(20);
});

function renderFinal() {
  show('s-final');
  const m = me();
  if (!m) return;
  const ranked = pub.players.filter((p) => !p.waiting).sort((a, b) => b.depth - a.depth);
  const rank = ranked.findIndex((p) => p.depth === m.depth) + 1;
  $('final-diver').src = diverIcon(m.color, m.helmet, 8);
  $('final-rank').textContent = rank === 1 ? 'YOU WON!' : `#${rank} OF ${ranked.length}`;
  $('final-depth').textContent = `${m.depth} m DEEP`;
}

function escapeHtml(s) { return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }

// ---------- boot ----------
if (code) connect();
else { show('s-code'); $('code-input').focus(); }
