'use strict';

/* ============================================================
   FLOCK — a two-player pigeon game
   ============================================================ */

const W = 720, H = 1450;
const PLAY = { x0: 40, y0: 100, x1: 680, y1: 1250 };
const TICK = 1 / 60;
const ROUND_TIME = 90;
const N_AI = 26;

/* flight: three take-offs for the whole match, ten seconds each. Fast, and
   visible from every corner of the roof - that is what you pay for it. */
const FLY_TIME = 10;
const FLY_CHARGES = 3;
const FLY_SPEED = 232;
const FLY_SUS = 30;      /* suspicion per second while airborne */

const PALETTE = [
  { body: '#8b96a3', wing: '#6c7885', head: '#9aa5b1', neck: '#5fa39a' },
  { body: '#79838f', wing: '#5c6672', head: '#8a94a0', neck: '#8a6fa8' },
  { body: '#98a0a8', wing: '#767f88', head: '#a6aeb6', neck: '#5fa39a' },
  { body: '#6c7682', wing: '#525b66', head: '#7c8694', neck: '#a88a6f' },
  { body: '#a3a9ae', wing: '#828a90', head: '#b0b6bb', neck: '#8a6fa8' },
  { body: '#8a6a4f', wing: '#6b5138', head: '#9b7a5d', neck: '#5fa39a' },
  { body: '#dfe3e6', wing: '#bcc2c7', head: '#eceff1', neck: '#c9a227' },
  { body: '#4a5058', wing: '#353a41', head: '#5a616a', neck: '#8a6fa8' },
  { body: '#b39a76', wing: '#8f7a5b', head: '#c2ab88', neck: '#5fa39a' }
];
const HATS = ['none', 'cap', 'beanie', 'party', 'helmet'];
const NECKS = ['none', 'scarf', 'bowtie', 'bandana'];
const WEARS = ['none', 'vest', 'harness', 'jersey'];
function randomLook(seed) {
  const r = (n) => Math.abs(Math.sin(seed * 12.9898 + n * 78.233) * 43758.5453) % 1;
  return {
    p: (r(1) * PALETTE.length) | 0,
    h: r(2) < 0.32 ? 1 + ((r(3) * 4) | 0) : 0,
    n: r(4) < 0.22 ? 1 + ((r(5) * 3) | 0) : 0,
    w: r(6) < 0.24 ? 1 + ((r(7) * 3) | 0) : 0
  };
}

const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const lerp = (a, b, t) => a + (b - a) * t;
const dist = (a, b, c, d) => Math.hypot(a - c, b - d);
const rand = (a, b) => a + Math.random() * (b - a);
const pick = arr => arr[(Math.random() * arr.length) | 0];

/* ---------------- audio ---------------- */
const Sound = {
  ctx: null, muted: localStorage.getItem('flock_muted') === '1',
  init() {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    if (!this.ctx || this.ctx.state === 'closed') {
      try { this.ctx = new AC(); } catch (e) { this.ctx = null; return; }
    }
    this.resume();
  },
  /* phones suspend or interrupt the audio context when the page is backgrounded,
     when a call comes in, or when the screen locks. Without this the context stays
     suspended and every sound is silent forever, which is what "the sound stopped" is. */
  resume() {
    const c = this.ctx;
    if (!c || c.state === 'closed') return;
    if (c.state !== 'running') { try { const r = c.resume(); if (r && r.catch) r.catch(() => {}); } catch (e) {} }
  },
  tone(freq, dur, type, gain, slideTo) {
    if (this.muted || !this.ctx) return;
    this.resume();
    const c = this.ctx, t = c.currentTime;
    const o = c.createOscillator(), g = c.createGain();
    o.type = type || 'sine';
    o.frequency.setValueAtTime(freq, t);
    if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(gain || 0.08, t + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(c.destination);
    o.start(t); o.stop(t + dur + 0.02);
  },
  noise(dur, gain, hp) {
    if (this.muted || !this.ctx) return;
    this.resume();
    const c = this.ctx, t = c.currentTime, n = Math.floor(c.sampleRate * dur);
    const buf = c.createBuffer(1, n, c.sampleRate), d = buf.getChannelData(0);
    for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / n);
    const src = c.createBufferSource(); src.buffer = buf;
    const f = c.createBiquadFilter(); f.type = 'highpass'; f.frequency.value = hp || 700;
    const g = c.createGain(); g.gain.value = gain || 0.12;
    src.connect(f); f.connect(g); g.connect(c.destination); src.start(t);
  },
  coo() { this.tone(320, 0.16, 'sine', 0.05, 260); setTimeout(() => this.tone(300, 0.2, 'sine', 0.045, 240), 130); },
  peck() { this.noise(0.04, 0.05, 2200); },
  shot() { this.noise(0.14, 0.28, 420); this.tone(140, 0.12, 'square', 0.1, 60); },
  mg() { this.noise(0.06, 0.18, 900); this.tone(190, 0.05, 'square', 0.07, 120); },
  boom() { this.noise(0.3, 0.34, 220); this.tone(80, 0.26, 'sine', 0.16, 40); },
  squawk() { this.tone(620, 0.22, 'sawtooth', 0.07, 300); },
  hit() { this.noise(0.22, 0.22, 300); this.tone(90, 0.3, 'sine', 0.14, 50); },
  win() { [523, 659, 784].forEach((f, i) => setTimeout(() => this.tone(f, 0.18, 'triangle', 0.07), i * 110)); },
  lose() { [392, 330, 262].forEach((f, i) => setTimeout(() => this.tone(f, 0.22, 'triangle', 0.07), i * 130)); },
  click() { this.tone(520, 0.05, 'square', 0.04); }
};

/* ---------------- world ---------------- */
function buildWorld(seed) {
  const obs = [];
  const layout = seed % 2;

  const tank = (x, y, r) => obs.push({ t: 'c', x, y, r, kind: 'tank' });
  const chimney = (x, y, w, h) => obs.push({ t: 'r', x, y, w, h, kind: 'chimney' });
  const ac = (x, y, w, h) => obs.push({ t: 'r', x, y, w, h, kind: 'ac' });
  const vent = (x, y, w, h) => obs.push({ t: 'r', x, y, w, h, kind: 'vent' });
  const sky = (x, y, w, h) => obs.push({ t: 'r', x, y, w, h, kind: 'sky' });

  if (layout === 0) {
    tank(150, 300, 64);
    chimney(468, 200, 98, 66);
    ac(520, 520, 96, 64);
    vent(112, 648, 94, 58);
    chimney(330, 900, 78, 96);
    ac(556, 980, 90, 62);
    sky(168, 1078, 132, 86);
  } else {
    chimney(300, 250, 82, 82);
    tank(566, 330, 60);
    ac(104, 520, 92, 62);
    vent(430, 620, 88, 56);
    chimney(200, 860, 86, 74);
    ac(540, 900, 98, 66);
    sky(348, 1112, 142, 82);
  }
  // static crumb piles, purely scenery (they also explain why pigeons peck here)
  const piles = [];
  for (let i = 0; i < 7; i++) {
    const sp = openSpot(null, obs, null);
    piles.push({ x: sp.x, y: sp.y, n: 5 + ((Math.random() * 5) | 0), seed: Math.random() * 6.28 });
  }
  G.piles = piles;
  return obs;
}

function openSpot(rng, obs, minFrom) {
  for (let i = 0; i < 200; i++) {
    const x = rand(PLAY.x0 + 40, PLAY.x1 - 40);
    const y = rand(PLAY.y0 + 40, PLAY.y1 - 40);
    if (blockedAt(x, y, 18, obs)) continue;
    if (minFrom && dist(x, y, minFrom.x, minFrom.y) < 260) continue;
    return { x, y };
  }
  return { x: W / 2, y: H / 2 };
}

function blockedAt(x, y, r, obs) {
  if (x < PLAY.x0 + r || x > PLAY.x1 - r || y < PLAY.y0 + r || y > PLAY.y1 - r) return true;
  for (let i = 0; i < obs.length; i++) {
    const o = obs[i];
    if (o.t === 'c') {
      const dx = x - o.x, dy = y - o.y;
      if (dx * dx + dy * dy < (o.r + r) * (o.r + r)) return true;
    } else if (x > o.x - r && x < o.x + o.w + r && y > o.y - r && y < o.y + o.h + r) return true;
  }
  return false;
}

/* airborne: over the chimney pots, still on the roof */
function moveAir(e, dx, dy) {
  const nx = clamp(e.x + dx, PLAY.x0 + 16, PLAY.x1 - 16);
  const ny = clamp(e.y + dy, PLAY.y0 + 16, PLAY.y1 - 16);
  const moved = (nx !== e.x || ny !== e.y);
  e.x = nx; e.y = ny;
  return moved;
}

function moveEnt(e, dx, dy, r) {
  if (!blockedAt(e.x + dx, e.y + dy, r, G.obs)) { e.x += dx; e.y += dy; return true; }
  if (!blockedAt(e.x + dx, e.y, r, G.obs)) { e.x += dx; return true; }
  if (!blockedAt(e.x, e.y + dy, r, G.obs)) { e.y += dy; return true; }
  return false;
}

/* ---------------- pigeons ---------------- */
function makePigeon(x, y, i) {
  return {
    x, y, dir: rand(0, Math.PI * 2), st: 0, stT: rand(0.2, 2.2),
    tx: x, ty: y, ph: rand(0, 6.28), ci: i % PALETTE.length, look: randomLook(i + 3),
    alive: true, fleeT: 0, peck: 0, hop: 0, size: rand(0.92, 1.08),
    wander: Math.random() < 0.55 ? 'crowd' : 'lone'
  };
}

function spawnFlock(obs) {
  const flock = [];
  for (let i = 0; i < N_AI; i++) {
    const s = openSpot(null, obs, null);
    flock.push(makePigeon(s.x, s.y, i));
  }
  return flock;
}

function chooseAI(p) {
  const r = Math.random();
  // crumbs pull pigeons in
  let crumb = null;
  for (const c of G.crumbs) {
    if (c.life > 0 && dist(p.x, p.y, c.x, c.y) < 460) { crumb = c; break; }
  }
  if (crumb && r < 0.62) {
    p.st = 1; p.stT = rand(2.4, 4.2);
    p.tx = crumb.x + rand(-46, 46); p.ty = crumb.y + rand(-46, 46);
    return;
  }
  if (r < 0.42) {            // walk somewhere
    p.st = 1; p.stT = rand(1.4, 3.4);
    for (let i = 0; i < 8; i++) {
      const a = rand(0, 6.283), d = rand(60, 240);
      const tx = clamp(p.x + Math.cos(a) * d, PLAY.x0 + 30, PLAY.x1 - 30);
      const ty = clamp(p.y + Math.sin(a) * d, PLAY.y0 + 30, PLAY.y1 - 30);
      if (!blockedAt(tx, ty, 14, G.obs)) { p.tx = tx; p.ty = ty; break; }
    }
  } else if (r < 0.74) {     // peck
    p.st = 2; p.stT = rand(0.8, 2.6); p.peck = 0;
  } else if (r < 0.88) {     // idle, looking around
    p.st = 0; p.stT = rand(0.5, 1.8); p.dir += rand(-1.4, 1.4);
  } else if (r < 0.97) {     // hop burst
    p.st = 3; p.stT = rand(0.35, 0.7);
    p.dir = rand(0, 6.283);
  } else {                   // flap
    p.st = 4; p.stT = rand(0.5, 0.9);
  }
}

function updateAI(p, dt) {
  if (!p.alive) return;
  p.ph += dt;

  if (p.fleeT > 0) {
    p.fleeT -= dt;
    const spd = 210;
    const ok = moveEnt(p, Math.cos(p.dir) * spd * dt, Math.sin(p.dir) * spd * dt, 11);
    if (!ok) p.dir += rand(-2, 2);
    p.st = 1;
    return;
  }

  p.stT -= dt;
  if (p.stT <= 0) chooseAI(p);

  if (p.st === 1) {
    const dx = p.tx - p.x, dy = p.ty - p.y;
    const d = Math.hypot(dx, dy);
    if (d < 5) { p.st = 2; p.stT = rand(0.7, 2.0); p.peck = 0; return; }
    const spd = p.wander === 'crowd' ? 52 : 40;
    p.dir = Math.atan2(dy, dx);
    const wob = Math.sin(p.ph * 7) * 0.22;
    if (!moveEnt(p, Math.cos(p.dir + wob) * spd * dt, Math.sin(p.dir + wob) * spd * dt, 11)) {
      p.st = 0; p.stT = rand(0.3, 0.9);
    }
  } else if (p.st === 3) {
    const spd = 190;
    if (!moveEnt(p, Math.cos(p.dir) * spd * dt, Math.sin(p.dir) * spd * dt, 11)) p.st = 0;
  } else if (p.st === 2) {
    p.peck += dt;
  }
}

function scareFlock(x, y, radius) {
  for (const p of G.flock) {
    if (!p.alive) continue;
    const d = dist(p.x, p.y, x, y);
    if (d < radius) {
      p.fleeT = rand(0.7, 1.5);
      p.dir = Math.atan2(p.y - y, p.x - x) + rand(-0.5, 0.5);
      p.st = 1;
    }
  }
}
