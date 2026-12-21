// Chiptune music + SFX synthesized with WebAudio (no audio files).
let ac = null;
let master, sfxBus, musicBus;
let musicOn = true;
let musicTimer = null;
let currentSong = null;

export function unlockAudio() {
  if (!ac) {
    ac = new (window.AudioContext || window.webkitAudioContext)();
    master = ac.createGain(); master.gain.value = 0.5; master.connect(ac.destination);
    sfxBus = ac.createGain(); sfxBus.gain.value = 0.9; sfxBus.connect(master);
    musicBus = ac.createGain(); musicBus.gain.value = 0.35; musicBus.connect(master);
  }
  if (ac.state !== 'running') ac.resume();
  return ac.state;
}
export const audioReady = () => !!ac && ac.state === 'running';

function tone(freq, start, dur, { type = 'square', vol = 0.2, slideTo = null, bus = sfxBus } = {}) {
  if (!ac) return;
  const t = ac.currentTime + start;
  const o = ac.createOscillator();
  const g = ac.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq, t);
  if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
  g.gain.setValueAtTime(vol, t);
  g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  o.connect(g).connect(bus);
  o.start(t); o.stop(t + dur + 0.02);
}

function noise(start, dur, { vol = 0.2, filter = 2000, sweepTo = null, bus = sfxBus } = {}) {
  if (!ac) return;
  const t = ac.currentTime + start;
  const len = Math.max(1, Math.floor(ac.sampleRate * dur));
  const buf = ac.createBuffer(1, len, ac.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
  const src = ac.createBufferSource(); src.buffer = buf;
  const f = ac.createBiquadFilter(); f.type = 'lowpass';
  f.frequency.setValueAtTime(filter, t);
  if (sweepTo) f.frequency.exponentialRampToValueAtTime(sweepTo, t + dur);
  const g = ac.createGain();
  g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  src.connect(f).connect(g).connect(bus);
  src.start(t); src.stop(t + dur);
}

const N = (n) => 440 * Math.pow(2, (n - 69) / 12); // midi -> Hz

export const sfx = {
  join() { tone(N(72), 0, 0.08); tone(N(79), 0.08, 0.12); },
  bloop() { tone(N(76), 0, 0.06, { vol: 0.15 }); tone(N(84), 0.05, 0.1, { vol: 0.15 }); },
  tick() { tone(N(96), 0, 0.03, { vol: 0.08, type: 'triangle' }); },
  buzzer() { tone(110, 0, 0.6, { type: 'sawtooth', vol: 0.25 }); tone(116, 0, 0.6, { type: 'square', vol: 0.15 }); },
  drumroll(dur = 1.4) {
    const hits = Math.floor(dur / 0.045);
    for (let i = 0; i < hits; i++) noise(i * 0.045, 0.04, { vol: 0.08 + (i / hits) * 0.22, filter: 1800 });
    noise(dur, 0.35, { vol: 0.45, filter: 4000 });
    tone(N(43), dur, 0.35, { type: 'triangle', vol: 0.5 });
  },
  whoosh() { noise(0, 0.45, { vol: 0.35, filter: 300, sweepTo: 6000 }); },
  tier(level) {
    const base = [60, 64, 67, 72][level] || 60;
    tone(N(base + 12), 0, 0.12, { vol: 0.2 });
    tone(N(base + 19), 0.08, 0.18, { vol: 0.18 });
  },
  fanfare() {
    const seq = [[72, 0], [76, 0.1], [79, 0.2], [84, 0.3], [79, 0.45], [84, 0.55]];
    seq.forEach(([n, t], i) => tone(N(n), t, i === seq.length - 1 ? 0.6 : 0.12, { vol: 0.22 }));
    seq.forEach(([n, t]) => tone(N(n - 12), t, 0.12, { vol: 0.12, type: 'triangle' }));
    noise(0.55, 0.5, { vol: 0.15, filter: 8000 });
  },
  clang() { tone(N(84), 0, 0.3, { type: 'square', vol: 0.18, slideTo: N(78) }); noise(0, 0.15, { vol: 0.2, filter: 5000 }); },
  sad() { [[67, 0], [66, 0.25], [65, 0.5]].forEach(([n, t]) => tone(N(n - 12), t, 0.25, { type: 'sawtooth', vol: 0.12 })); tone(N(52), 0.75, 0.7, { type: 'sawtooth', vol: 0.12, slideTo: N(46) }); },
  whistle(dur = 2.2) { tone(1800, 0, dur, { type: 'sine', vol: 0.1, slideTo: 220 }); for (let i = 0; i < 10; i++) tone(600 + Math.random() * 900, Math.random() * dur, 0.05, { type: 'sine', vol: 0.05 }); },
  splash() { noise(0, 0.6, { vol: 0.4, filter: 3000, sweepTo: 200 }); },
  shuffle() { for (let i = 0; i < 6; i++) noise(i * 0.06, 0.05, { vol: 0.12, filter: 3000 }); },
  banner() { tone(N(79), 0, 0.1); tone(N(83), 0.1, 0.1); tone(N(86), 0.2, 0.3); },
  rumble(dur = 5) { noise(0, dur, { vol: 0.5, filter: 120 }); tone(38, 0, dur, { type: 'sine', vol: 0.4 }); },
  firework() { noise(0, 0.08, { vol: 0.3, filter: 6000 }); noise(0.08, 0.6, { vol: 0.2, filter: 1500, sweepTo: 200 }); },
  redx() { tone(160, 0, 0.18, { type: 'square', vol: 0.15 }); },
  appeal() { tone(N(67), 0, 0.1); tone(N(67), 0.15, 0.1); tone(N(74), 0.3, 0.25); },
  approve() { tone(N(72), 0, 0.08); tone(N(76), 0.08, 0.08); tone(N(79), 0.16, 0.2); },
  deny() { tone(N(55), 0, 0.15, { type: 'sawtooth', vol: 0.15 }); tone(N(50), 0.15, 0.3, { type: 'sawtooth', vol: 0.15 }); },
};

// Songs: [melody notes (midi or 0 rest)], [bass notes], tempo (16th-note seconds)
const SONGS = {
  lobby: {
    step: 0.15,
    mel: [72, 0, 76, 79, 0, 76, 72, 0, 74, 0, 77, 81, 0, 77, 74, 0, 72, 0, 76, 79, 0, 84, 83, 79, 77, 0, 74, 71, 72, 0, 0, 0],
    bass: [48, 0, 55, 0, 48, 0, 55, 0, 50, 0, 57, 0, 50, 0, 57, 0, 48, 0, 55, 0, 52, 0, 55, 0, 43, 0, 50, 0, 48, 0, 43, 0],
  },
  think: {
    step: 0.13,
    mel: [69, 0, 0, 72, 0, 0, 71, 0, 69, 0, 0, 67, 0, 64, 0, 0, 65, 0, 0, 69, 0, 0, 67, 0, 65, 0, 64, 0, 62, 0, 64, 0],
    bass: [45, 0, 45, 0, 45, 0, 45, 0, 41, 0, 41, 0, 41, 0, 41, 0, 43, 0, 43, 0, 43, 0, 43, 0, 40, 0, 40, 0, 44, 0, 44, 0],
  },
  deep: {
    step: 0.2,
    mel: [57, 0, 0, 0, 60, 0, 0, 0, 59, 0, 0, 0, 55, 0, 0, 0],
    bass: [33, 0, 0, 0, 33, 0, 0, 0, 31, 0, 0, 0, 28, 0, 0, 0],
  },
  finale: {
    step: 0.12,
    mel: [72, 76, 79, 84, 79, 76, 72, 76, 74, 77, 81, 86, 81, 77, 74, 77, 76, 79, 84, 88, 84, 79, 76, 79, 79, 0, 84, 0, 84, 0, 0, 0],
    bass: [48, 0, 48, 0, 55, 0, 55, 0, 50, 0, 50, 0, 57, 0, 57, 0, 52, 0, 52, 0, 55, 0, 55, 0, 43, 0, 43, 0, 48, 0, 0, 0],
  },
};

export function playSong(name, speed = 1) {
  if (currentSong === name + speed) return;
  stopSong();
  currentSong = name + speed;
  const song = SONGS[name];
  if (!song || !ac) return;
  let i = 0;
  const step = song.step / speed;
  const tickFn = () => {
    if (musicOn && ac) {
      const m = song.mel[i % song.mel.length];
      const b = song.bass[i % song.bass.length];
      if (m) tone(N(m), 0, step * 0.9, { vol: 0.12, bus: musicBus });
      if (b) tone(N(b), 0, step * 1.6, { type: 'triangle', vol: 0.3, bus: musicBus });
      if (i % 4 === 0) noise(0, 0.03, { vol: 0.05, filter: 7000, bus: musicBus });
    }
    i++;
  };
  tickFn();
  musicTimer = setInterval(tickFn, step * 1000);
}
export function stopSong() { clearInterval(musicTimer); musicTimer = null; currentSong = null; }
export function toggleMusic() { musicOn = !musicOn; return musicOn; }
export const isMusicOn = () => musicOn;
