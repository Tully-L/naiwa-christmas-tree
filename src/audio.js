// ---------- sound: Jingle Bells loop + bell effects, all synthesized with WebAudio (no files) ----------
const AC = window.AudioContext || window.webkitAudioContext;
const BPM = 132, BEAT = 60 / BPM;
const hz = (m) => 440 * Math.pow(2, (m - 69) / 12);

// chorus of "Jingle Bells" (public domain), [midi, beats]; 16 bars of 4/4
const L1 = [[76, 1], [76, 1], [76, 2], [76, 1], [76, 1], [76, 2], [76, 1], [79, 1], [72, 1.5], [74, 0.5], [76, 4]];
const MEL = [
  ...L1,
  [77, 1], [77, 1], [77, 1.5], [77, 0.5], [77, 1], [76, 1], [76, 1], [76, 0.5], [76, 0.5], [76, 1], [74, 1], [74, 1], [76, 1], [74, 2], [79, 2],
  ...L1,
  [77, 1], [77, 1], [77, 1], [77, 1], [77, 1], [76, 1], [76, 1], [76, 0.5], [76, 0.5], [79, 1], [79, 1], [77, 1], [74, 1], [72, 4],
];
const BASS = [48, 48, 48, 48, 53, 48, 50, 55, 48, 48, 48, 48, 53, 48, 55, 48];
const LOOP = 64;
const EV = [];
let b = 0;
for (const [m, d] of MEL) { EV.push({ b, k: 'mel', m, d }); b += d; }
BASS.forEach((m, i) => { EV.push({ b: i * 4, k: 'bass', m, d: 2 }); EV.push({ b: i * 4 + 2, k: 'bass', m: m + 7, d: 2 }); });
for (let i = 0; i < LOOP * 2; i++) EV.push({ b: i / 2, k: 'shake', v: i % 2 ? 0.45 : 1 });
EV.sort((x, y) => x.b - y.b);

let ctx = null, master = null, musicBus = null, fxBus = null, noise = null;
let playing = false, autoStarted = false, timer = 0, loopT0 = 0, idx = 0, notes = 0;

function init() {
  if (ctx || !AC) return !!ctx;
  ctx = new AC();
  master = ctx.createGain(); master.gain.value = 0.8; master.connect(ctx.destination);
  musicBus = ctx.createGain(); musicBus.gain.value = 0; musicBus.connect(master);
  fxBus = ctx.createGain(); fxBus.gain.value = 1; fxBus.connect(master);
  noise = ctx.createBuffer(1, ctx.sampleRate * 0.3, ctx.sampleRate);
  const d = noise.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  return true;
}

// bell-like tone: partials with fast attack, exponential decay
function bell(f, t, decay, vol, dest, partials) {
  for (const [r, a] of partials) {
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = 'sine'; o.frequency.value = f * r;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(vol * a, t + 0.006);
    g.gain.exponentialRampToValueAtTime(0.0001, t + decay / r);
    o.connect(g); g.connect(dest); o.start(t); o.stop(t + decay / r + 0.05);
  }
  notes++;
}
const MEL_P = [[1, 1], [2, 0.32], [3, 0.12]];
const DING_P = [[1, 1], [2.76, 0.35], [5.4, 0.12]];

function bassNote(f, t, dur) {
  const o = ctx.createOscillator(), g = ctx.createGain();
  o.type = 'triangle'; o.frequency.value = f;
  g.gain.setValueAtTime(0.0001, t);
  g.gain.linearRampToValueAtTime(0.16, t + 0.02);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g); g.connect(musicBus); o.start(t); o.stop(t + dur + 0.05);
}

function shake(t, v) {
  const s = ctx.createBufferSource(), hp = ctx.createBiquadFilter(), g = ctx.createGain();
  s.buffer = noise; hp.type = 'highpass'; hp.frequency.value = 7000;
  g.gain.setValueAtTime(0.0001, t);
  g.gain.linearRampToValueAtTime(0.09 * v, t + 0.01);
  g.gain.exponentialRampToValueAtTime(0.0001, t + 0.14);
  s.connect(hp); hp.connect(g); g.connect(musicBus); s.start(t); s.stop(t + 0.2);
}

function play(e, t) {
  if (e.k === 'mel') bell(hz(e.m), t, Math.max(0.7, e.d * BEAT * 1.4), 0.22, musicBus, MEL_P);
  else if (e.k === 'bass') bassNote(hz(e.m), t, e.d * BEAT * 0.9);
  else shake(t, e.v);
}

// look-ahead scheduler
function tick() {
  const until = ctx.currentTime + 0.35;
  for (;;) {
    const e = EV[idx], t = loopT0 + e.b * BEAT;
    if (t > until) break;
    if (t >= ctx.currentTime - 0.05) play(e, t);
    if (++idx >= EV.length) { idx = 0; loopT0 += LOOP * BEAT; }
  }
}

function startMusic() {
  if (!init()) return;
  if (ctx.state !== 'running') ctx.resume();
  if (playing) return;
  playing = true; idx = 0; loopT0 = ctx.currentTime + 0.12;
  musicBus.gain.cancelScheduledValues(ctx.currentTime);
  musicBus.gain.setValueAtTime(musicBus.gain.value, ctx.currentTime);
  musicBus.gain.linearRampToValueAtTime(1, ctx.currentTime + 0.3);
  tick(); timer = setInterval(tick, 100);
}
function stopMusic() {
  if (!playing) return;
  playing = false; clearInterval(timer); timer = 0;
  musicBus.gain.cancelScheduledValues(ctx.currentTime);
  musicBus.gain.setValueAtTime(musicBus.gain.value, ctx.currentTime);
  musicBus.gain.linearRampToValueAtTime(0, ctx.currentTime + 0.25);
}

function fx(fn) {
  if (!init()) return;
  if (ctx.state !== 'running') ctx.resume();
  fn(ctx.currentTime + 0.01);
}
const PENTA = [84, 86, 88, 91, 93, 96];
const pick = (a) => a[(Math.random() * a.length) | 0];
// frog tap
export const ding = () => fx((t) => bell(hz(pick(PENTA)), t, 1.4, 0.3, fxBus, DING_P));
// star tap / fireworks: rising chime run
export const chime = () => fx((t) => [84, 88, 91, 96, 100, 103].forEach((m, i) => bell(hz(m), t + i * 0.06, 1.2, 0.2, fxBus, DING_P)));
// buttons
export const tap = () => fx((t) => bell(hz(96), t, 0.35, 0.12, fxBus, DING_P));

export function setMusic(on) { if (on) startMusic(); else stopMusic(); }

// browsers only allow sound after a user gesture: start the song on the first one
export function initAudio(skip) {
  const unlock = (e) => {
    if (skip && e.target && e.target.closest && e.target.closest(skip)) return;
    if (!init()) return;
    if (ctx.state !== 'running') ctx.resume();
    if (!autoStarted) { autoStarted = true; startMusic(); }
  };
  ['pointerdown', 'touchend', 'click', 'keydown'].forEach((n) => addEventListener(n, unlock, true));
  document.addEventListener('visibilitychange', () => {
    if (!ctx) return;
    if (document.hidden) ctx.suspend(); else ctx.resume();
  });
}

export const audioState = () => ({ ctx: ctx ? ctx.state : 'none', playing, notes });
