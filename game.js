'use strict';

/* ---------------- game state ---------------- */
const G = {
  screen: 'menu',
  view: 'third',            // third | first
  myLook: null,
  myName: '',
  mode: 'online',           // online | practice
  role: 'host',             // host | guest
  code: '', sess: '',
  round: 1, myWins: 0, theirWins: 0,
  seed: 1, obs: [], flock: [], crumbs: [], bullets: [], fx: [],
  me: null, them: null,
  timeLeft: ROUND_TIME, tick: 0, running: false,
  net: null, lastPeer: 0, peerHere: false,
  input: { tx: 0, ty: 0, active: false, fpDir: null, padDir: null },
  myName: '',
  pecking: false,
  stationary: 0, lastDir: 0, straightT: 0,
  shotgun: 0,
  botTimer: 0, botTarget: null, botCooldown: 0,
  flightCharges: FLY_CHARGES,
  rec: null, spot: null, gunTell: null,
  endInfo: null
};

const now = () => performance.now() / 1000;

/* ---------------- weapons ---------------- */
/* unlimited ammo: the cost of firing is the tell, not the bullet */
const WEAPONS = [
  { id: 'pistol',  name: 'pistol',    cool: 0.32, pellets: 1, spread: 0.016, speed: 900, life: 1.5,
    sus: 11, flock: 300, burst: 1, gap: 0,    tell: 2.0 },
  { id: 'mg',      name: 'machine gun', cool: 0.70, pellets: 1, spread: 0.085, speed: 830, life: 1.2,
    sus: 4.2, flock: 250, burst: 5, gap: 0.072, tell: 2.0 },
  { id: 'shotgun', name: 'shotgun',   cool: 0.95, pellets: 7, spread: 0.30,  speed: 780, life: 0.26,
    sus: 19, flock: 560, burst: 1, gap: 0,    tell: 2.0 }
];
const wep = p => WEAPONS[(p && p.weapon) || 0];

function loadName() {
  try { return localStorage.getItem('flock_name') || ''; } catch (e) { return ''; }
}

function loadLook() {
  try {
    const raw = JSON.parse(localStorage.getItem('flock_look') || 'null');
    if (raw && typeof raw.p === 'number') {
      const s = (typeof raw.s === 'number' && raw.s >= 1 && raw.s <= 10) ? Math.round(raw.s) : 3;
      return { p: raw.p, h: raw.h || 0, n: raw.n || 0, w: raw.w || 0, s: s };
    }
  } catch (e) {}
  return { p: 0, h: 0, n: 0, w: 0, s: 3 };
}
function saveLook(look) {
  G.myLook = look;
  try { localStorage.setItem('flock_look', JSON.stringify(look)); } catch (e) {}
}

function makePlayer(x, y, ci, look) {
  return {
    x, y, dir: -Math.PI / 2, ci, look: look || randomLook(ci + 1), gun: false, sus: 0, susTotal: 0,
    weapon: 0, fireT: 0, burstLeft: 0, burstT: 0, aimX: 0, aimY: 0, tellT: 0,
    crumbs: 2, alive: true, ph: Math.random() * 6.28,
    peck: 0, speed: 0, moving: false, muzzle: 0, spookT: 0,
    flying: false, flyT: 0, alt: 0, spookCd: 0, susWhy: ''
  };
}

/* ---------------- round flow ---------------- */
function newRound(seed, spawns) {
  G.seed = seed;
  G.obs = buildWorld(seed);
  G.flock = spawnFlock(G.obs);
  G.crumbs = [];
  G.bullets = [];
  G.fx = [];
  G.timeLeft = ROUND_TIME;
  G.tick = 0;
  G.running = true;
  G.stationary = 0;
  G.lastDir = -Math.PI / 2;
  G.straightT = 0;
  G.botTimer = 2.2; G.botTarget = null; G.botCooldown = 6;
  G.spot = null; G.gunTell = null;
  G.rec = { on: true, t: 0, mine: [], theirs: [], flock: [], ev: [] };

  const a = spawns ? spawns[0] : openSpot(null, G.obs, null);
  const b = spawns ? spawns[1] : openSpot(null, G.obs, a);

  const ciMe = (Math.random() * PALETTE.length) | 0;
  let ciThem = (Math.random() * PALETTE.length) | 0;
  if (ciThem === ciMe) ciThem = (ciThem + 1) % PALETTE.length;

  G.myName = G.myName || loadName();
  G.me = makePlayer(a.x, a.y, ciMe, G.myLook || loadLook());
  G.them = makePlayer(b.x, b.y, ciThem);
  G.them.gun = false;
  G.me.dir = Math.atan2(H / 2 - a.y, W / 2 - a.x);
  G.them.dir = Math.atan2(H / 2 - b.y, W / 2 - b.x);
}

function beginOnlineRound(isHost) {
  const seed = (Math.random() * 1e6) | 0;
  if (isHost) {
    G.sess = 's' + ((Math.random() * 1e9) | 0);
    const obs = buildWorld(seed);
    const a = openSpot(null, obs, null);
    const b = openSpot(null, obs, a);
    G.net.send({ k: 'start', sess: G.sess, round: G.round, seed, spawns: [a, b] });
    newRound(seed, [a, b]);
    G.running = true;
  }
}

function endRound(winner, reason) {
  if (!G.running) return;
  G.running = false;
  if (G.rec) G.rec.on = false;
  G.endInfo = { winner, reason };
  const meWon = winner === 'me';
  if (meWon) { G.myWins++; Sound.win(); } else if (winner === 'them') { G.theirWins++; Sound.lose(); }
  if (G.role === 'host' || G.mode === 'practice') {
    G.net && G.net.send({ k: 'end', winner, reason, round: G.round });
  }
  showEndScreen(winner, reason);
}

/* ---------------- player update ---------------- */
function angDiff(a, b) {
  let d = a - b;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return d;
}

function updateMe(dt) {
  const p = G.me;
  if (!p || !p.alive) return;
  p.ph += dt;
  p.muzzle = Math.max(0, p.muzzle - dt);
  p.spookT = Math.max(0, p.spookT - dt);
  p.fireT = Math.max(0, p.fireT - dt);
  p.tellT = Math.max(0, p.tellT - dt);
  p.spookCd = Math.max(0, p.spookCd - dt);
  p.alt = lerp(p.alt || 0, p.flying ? 1 : 0, Math.min(1, dt * 7));

  /* the wings give out on their own after ten seconds */
  if (p.flying) {
    p.flyT -= dt;
    if (p.flyT <= 0) endFlight();
  }

  if (p.burstLeft > 0) {
    p.burstT -= dt;
    while (p.burstLeft > 0 && p.burstT <= 0) {
      const w = wep(p);
      p.burstLeft--;
      p.burstT += w.gap;
      fireRound(p, 'me', p.aimX, p.aimY);
      if (G.mode !== 'practice') G.net && G.net.send({ k: 'ev', e: 'shot', x: Math.round(p.x), y: Math.round(p.y), tx: Math.round(p.aimX), ty: Math.round(p.aimY), w: p.weapon });
    }
  }

  const maxSpd = p.flying ? FLY_SPEED : (p.gun ? 64 : 108);
  let spd = 0, wantDir = p.dir;

  if (G.pecking && !p.flying) {
    p.peck += dt;
    p.speed = 0;
    p.moving = false;
  } else {
    if (G.input.active) {
      const fd = G.input.padDir || G.input.fpDir;
      const dx = (fd ? p.x + fd.x * fd.reach : G.input.tx) - p.x;
      const dy = (fd ? p.y + fd.y * fd.reach : G.input.ty) - p.y;
      const d = Math.hypot(dx, dy);
      if (d > 6) {
        wantDir = Math.atan2(dy, dx);
        spd = clamp(d / 70, 0.25, 1) * maxSpd;
        p.moving = true;
      }
    }
    if (spd > 0) {
      if (p.flying) moveAir(p, Math.cos(wantDir) * spd * dt, Math.sin(wantDir) * spd * dt);
      else moveEnt(p, Math.cos(wantDir) * spd * dt, Math.sin(wantDir) * spd * dt, 12);
      if (G.view !== 'first') p.dir = wantDir;
    } else {
      p.moving = false;
    }
    p.speed = spd;
  }

  /* ---- suspicion: the whole game ----
     Everything a person does that a pigeon would not. The bar is the same
     number the other player's screen reads, so it is honest: at 70 the roof
     starts pointing at you, at 100 they get your exact spot. */
  let d = 0, why = '';
  if (p.flying) { d += FLY_SUS; why = 'up in the air'; }
  if (p.gun) { d += 30; if (!p.flying) why = 'gun up'; }
  if (p.tellT > 0) { d += 45; why = 'you just fired'; }
  const fast = p.speed > 74;

  if (!p.flying) {
    if (fast) {
      const dev = Math.abs(angDiff(p.dir, G.lastDir));
      if (dev < 0.06) G.straightT += dt; else G.straightT = Math.max(0, G.straightT - dt * 2);
      if (G.straightT > 0.45) { d += 16; if (!why) why = 'walking too straight'; }
    } else {
      G.straightT = Math.max(0, G.straightT - dt * 2);
    }
    if (p.speed < 5 && !G.pecking) G.stationary += dt; else G.stationary = 0;
    if (G.stationary > 2.4) { d += 22; why = 'standing still'; }
    if (G.pecking) d -= 30;
    else if (!fast) d -= 9;
  } else {
    G.straightT = Math.max(0, G.straightT - dt * 2);
    G.stationary = 0;
  }
  G.lastDir = p.dir;

  p.susWhy = d > 4 ? why : '';
  p.sus = clamp(p.sus + d * dt, 0, 100);
  p.susTotal += Math.max(0, d) * dt;

  if (p.sus >= 100) {
    if (p.flying) {
      /* pinned at the top: the beacon stays on you for the whole flight */
      p.sus = 100;
      if (p.spookCd <= 0) { p.spookCd = 2.6; revealSpook(p); }
    } else {
      p.sus = 45;
      revealSpook(p);
    }
  }
}

/* the moment the roof points at you: your exact spot, on their screen */
function revealSpook(p) {
  p.spookT = 1.1;
  Sound.squawk();
  addFx({ t: 'ring', x: p.x, y: p.y, r: 8, max: 170, life: 0.85, color: '#e4572e' });
  if (G.mode !== 'practice') {
    G.net && G.net.send({ k: 'ev', e: 'spotted', x: Math.round(p.x), y: Math.round(p.y) });
  } else {
    G.spot = { x: p.x, y: p.y, t: now() };
  }
  recEv('spook', p.x, p.y);
  toast('too twitchy — they know where you are');
}

/* ---------------- flight ---------------- */
function toggleFlight() {
  const p = G.me;
  if (!G.running || !p || !p.alive) return;
  if (p.flying) { endFlight(); return; }
  if (G.flightCharges <= 0) { toast('no flights left this match'); return; }
  G.flightCharges--;
  p.flying = true;
  p.flyT = FLY_TIME;
  p.peck = 0;
  G.pecking = false;
  if (typeof $ === 'function' && $('peckBtn')) $('peckBtn').classList.remove('on');
  addFx({ t: 'ring', x: p.x, y: p.y, r: 6, max: 110, life: 0.6, color: '#9be3ff' });
  recEv('fly', p.x, p.y);
  Sound.click();
  toast('up. ten seconds, and everyone can see you');
  updateHUD();
}

function endFlight() {
  const p = G.me;
  if (!p || !p.flying) return;
  p.flying = false;
  p.flyT = 0;
  if (blockedAt(p.x, p.y, 14, G.obs)) {
    const s = openSpot(null, G.obs, null);
    p.x = s.x; p.y = s.y;
  }
  addFx({ t: 'puff', x: p.x, y: p.y, life: 0.4, r: 5 });
  updateHUD();
}

/* ---------------- bot (practice) ---------------- */
function updateBot(dt) {
  const b = G.them;
  if (!b) return;
  b.ph += dt;
  b.muzzle = Math.max(0, b.muzzle - dt);
  G.botCooldown -= dt;
  G.botTimer -= dt;

  if (b.spookT > 0) { b.spookT -= dt; b.speed = 0; return; }

  if (!G.botTarget || G.botTimer <= 0 || dist(b.x, b.y, G.botTarget.x, G.botTarget.y) < 12) {
    const s = openSpot(null, G.obs, null);
    G.botTarget = s;
    G.botTimer = rand(2.5, 5.5);
    b.gun = false;
    // sometimes it stops and pecks instead of walking
    if (Math.random() < 0.34) { b.peck += 1; }
  }

  if (b.peck > 0) {
    b.peck -= dt;
    b.speed = 0;
    b.sus = Math.max(0, b.sus - 26 * dt);
    return;
  }

  const dx = G.botTarget.x - b.x, dy = G.botTarget.y - b.y;
  const d = Math.hypot(dx, dy) || 1;
  const spd = 48;
  b.dir = Math.atan2(dy, dx);
  moveEnt(b, dx / d * spd * dt, dy / d * spd * dt, 12);
  b.speed = spd;

  // it "notices" you: your tell, your gun, or your speed
  const me = G.me;
  let noticed = 0;
  if (me.sus > 68) noticed += 0.9;
  if (me.gun) noticed += 1.2;
  if (me.speed > 95) noticed += 0.35;
  if (dist(b.x, b.y, me.x, me.y) < 90) noticed += 0.5;
  if (me.spookT > 0) noticed += 1.5;
  if (me.flying) noticed += 1.4;

  if (noticed > 0 && G.botCooldown <= 0 && Math.random() < noticed * dt * 2.2) {
    b.gun = true;
    b.dir = Math.atan2(me.y - b.y, me.x - b.x);
    setTimeout(() => {
      if (!G.running || !b.alive) return;
      fireRound(b, 'them', me.x + rand(-9, 9), me.y + rand(-9, 9));
    }, 260);
    G.botCooldown = rand(7, 13);
  }
}

/* ---------------- bullets ---------------- */
function fireRound(shooter, owner, tx, ty) {
  const w = wep(shooter);
  const base = Math.atan2(ty - shooter.y, tx - shooter.x);
  shooter.dir = base;
  for (let i = 0; i < w.pellets; i++) {
    const a = base + (Math.random() - 0.5) * w.spread * 2;
    G.bullets.push({
      x: shooter.x + Math.cos(a) * 16, y: shooter.y + Math.sin(a) * 16,
      vx: Math.cos(a) * w.speed, vy: Math.sin(a) * w.speed, owner, life: w.life, dead: false
    });
  }
  shooter.muzzle = 0.1;
  shooter.tellT = w.tell;
  shooter.sus = clamp(shooter.sus + w.sus, 0, 100);
  if (w.id === 'mg') Sound.mg(); else if (w.id === 'shotgun') Sound.boom(); else Sound.shot();
  scareFlock(shooter.x, shooter.y, w.flock);
  addFx({ t: 'flash', x: shooter.x + Math.cos(base) * 18, y: shooter.y + Math.sin(base) * 18, life: 0.12, dir: base });
  if (owner === 'me') {
    G.gunTell = { x: shooter.x, y: shooter.y, t: now() };
    recEv('shot', shooter.x, shooter.y);
    updateHUD();
  }
}

function updateBullets(dt) {
  for (const b of G.bullets) {
    if (b.dead) continue;
    b.life -= dt;
    const steps = 3;
    for (let s = 0; s < steps && !b.dead; s++) {
      b.x += b.vx * dt / steps; b.y += b.vy * dt / steps;
      if (blockedAt(b.x, b.y, 2, G.obs)) {
        b.dead = true;
        addFx({ t: 'puff', x: b.x, y: b.y, life: 0.35, r: 4 });
        break;
      }
      if (b.owner === 'me' || b.owner === 'them') {
        const other = b.owner === 'me' ? G.them : G.me;
        if (other && other.alive && dist(b.x, b.y, other.x, other.y) < 17) {
          b.dead = true;
          onHumanHit(b.owner);
          break;
        }
        for (let i = 0; i < G.flock.length; i++) {
          const p = G.flock[i];
          if (!p.alive) continue;
          if (dist(b.x, b.y, p.x, p.y) < 14) {
            b.dead = true;
            killAI(i, b.x, b.y, b.owner);
            break;
          }
        }
      }
    }
    if (b.life <= 0) b.dead = true;
  }
  G.bullets = G.bullets.filter(b => !b.dead);
}

function killAI(idx, x, y, owner) {
  const p = G.flock[idx];
  if (!p || !p.alive) return;
  p.alive = false;
  addFx({ t: 'feathers', x, y, life: 0.8, n: 9 });
  Sound.hit();
  if (owner === 'me') hitMark();
  scareFlock(x, y, 300);
  if (G.mode === 'practice') return;
  G.net && G.net.send({ k: 'ev', e: 'aihit', i: idx, x, y });
  // a wrong guess tells the roof where you are
  const me = G.me;
  addFx({ t: 'ping', x: me.x, y: me.y, life: 2, color: '#e4572e' });
  toast('you shot a pigeon. they saw where that came from.');
}

function onHumanHit(owner) {
  const meWon = owner === 'me';
  addFx({ t: 'feathers', x: (meWon ? G.them.x : G.me.x), y: (meWon ? G.them.y : G.me.y), life: 1.1, n: 16 });
  Sound.hit();
  if (meWon) hitMark();
  if (meWon) { G.them.alive = false; } else { G.me.alive = false; }
  if (G.mode === 'practice') { endRound(meWon ? 'me' : 'them', 'kill'); return; }
  if (meWon) {
    // I am the shooter and I say it landed; the host confirms the round for both
    if (G.role === 'guest') G.net && G.net.send({ k: 'ev', e: 'kill', w: 'them' });
    endRound('me', 'kill');
  } else {
    endRound('them', 'kill');
  }
}

function shootAt(tx, ty) {
  const p = G.me;
  if (!G.running || !p || !p.alive) return;
  if (!p.gun) { toast('gun down — tap the gun first'); return; }
  if (p.fireT > 0) return;
  const w = wep(p);
  p.fireT = w.cool;
  p.aimX = tx; p.aimY = ty;
  p.burstLeft = w.burst - 1;
  p.burstT = w.gap;
  fireRound(p, 'me', tx, ty);
  if (G.mode !== 'practice') G.net && G.net.send({ k: 'ev', e: 'shot', x: Math.round(p.x), y: Math.round(p.y), tx: Math.round(tx), ty: Math.round(ty), w: p.weapon });
  updateHUD();
}

function setWeapon(i) {
  const p = G.me;
  if (!p || !G.running) return;
  p.weapon = (i + WEAPONS.length) % WEAPONS.length;
  p.burstLeft = 0;
  Sound.click();
  toast(WEAPONS[p.weapon].name + (p.weapon === 1 ? '. loud and sloppy.' : p.weapon === 2 ? '. close range only.' : '. one clean shot.'));
  updateHUD();
}

function throwCrumbs(tx, ty) {
  const p = G.me;
  if (!G.running || !p || p.crumbs <= 0) return;
  p.crumbs--;
  G.crumbs.push({ x: tx, y: ty, life: 6, born: now() });
  addFx({ t: 'crumbs', x: tx, y: ty, life: 0.6 });
  Sound.peck();
  if (G.mode !== 'practice') G.net && G.net.send({ k: 'ev', e: 'crumb', x: tx, y: ty });
  updateHUD();
}

/* ---------------- round recording (for the replay) ---------------- */
function recEv(kind, x, y) {
  const R = G.rec;
  if (!R || !R.on) return;
  if (R.ev.length > 60) R.ev.shift();
  R.ev.push([+R.t.toFixed(2), kind, Math.round(x || 0), Math.round(y || 0)]);
}

/* ---------------- fx ---------------- */
function addFx(o) { o.t0 = now(); G.fx.push(o); if (G.fx.length > 90) G.fx.shift(); }

function updateFx(dt) {
  const t = now();
  for (const f of G.fx) {
    if (f.t === 'ping') f.r = (f.r || 10) + 90 * dt;
    if (f.t === 'ring') f.r = (f.r || 8) + (f.max || 120) * dt;
  }
  G.fx = G.fx.filter(f => (t - f.t0) < (f.life || 0.5));
  for (const c of G.crumbs) c.life -= dt;
  G.crumbs = G.crumbs.filter(c => c.life > 0);
}

/* ---------------- recording for the replay ----------------
   A round is 90 s; at 20 samples a second that is 1800 rows per player, which a
   phone carries without noticing. The replay only ever reads it. */
function recordTick(dt) {
  const R = G.rec;
  if (!R || !R.on) return;
  R.t += dt;
  const p = G.me;
  if (!p) return;
  if (G.tick % 3 === 0) {
    R.mine.push([+R.t.toFixed(2), Math.round(p.x), Math.round(p.y), +p.dir.toFixed(2),
                 p.gun ? 1 : 0, Math.round(p.sus), p.flying ? 1 : 0, p.tellT > 0 ? 1 : 0]);
    const q = G.them;
    if (q) R.theirs.push([+R.t.toFixed(2), Math.round(q.x), Math.round(q.y), +q.dir.toFixed(2),
                          q.gun ? 1 : 0, Math.round(q.sus || 0), q.flying ? 1 : 0, (q.tellT || 0) > 0 ? 1 : 0]);
  }
  if (G.tick % 20 === 0) {
    const pts = [];
    for (const a of G.flock) if (a.alive) pts.push(Math.round(a.x), Math.round(a.y));
    R.flock.push([+R.t.toFixed(2), pts]);
  }
}

/* ---------------- main loop ---------------- */
let acc = 0, lastT = 0;
function frame(t) {
  requestAnimationFrame(frame);
  if (!lastT) lastT = t;
  let dt = (t - lastT) / 1000;
  lastT = t;
  if (dt > 0.25) dt = 0.25;

  if (G.screen === 'play' && G.running) {
    acc += dt;
    let steps = 0;
    while (acc >= TICK && steps < 4) {
      step(TICK);
      acc -= TICK;
      steps++;
    }
    if (steps >= 4) acc = 0;
  }
  render();
}

function step(dt) {
  G.tick++;
  recordTick(dt);
  updateMe(dt);
  if (G.mode === 'practice') updateBot(dt);
  if (G.role === 'host' || G.mode === 'practice') {
    for (const p of G.flock) updateAI(p, dt);
  }
  updateBullets(dt);
  updateFx(dt);
  if (G.me) G.me.alt = lerp(G.me.alt || 0, G.me.flying ? 1 : 0, Math.min(1, dt * 7));
  if (G.them) G.them.alt = lerp(G.them.alt || 0, G.them.flying ? 1 : 0, Math.min(1, dt * 7));

  G.timeLeft -= dt;
  if (G.timeLeft <= 0) {
    G.timeLeft = 0;
    if (G.role === 'host' || G.mode === 'practice') {
      const a = G.me.susTotal, b = G.them.susTotal;
      let w = 'draw';
      if (a < b - 0.5) w = 'me'; else if (b < a - 0.5) w = 'them';
      endRound(w, 'time');
    }
  }

  // net out
  if (G.mode !== 'practice' && G.net && G.tick % 6 === 0) {
    const p = G.me;
    G.net.send({ k: 'st', x: Math.round(p.x), y: Math.round(p.y), d: +p.dir.toFixed(2), g: p.gun ? 1 : 0, s: Math.round(p.sus), w: p.weapon, c: p.crumbs, lk: p.look, pk: G.pecking ? 1 : 0, mv: p.speed > 10 ? 1 : 0,
                 f: p.flying ? 1 : 0, ft: +p.flyT.toFixed(1), tl: p.tellT > 0 ? 1 : 0 });
  }
  if (G.mode !== 'practice' && G.net && G.role === 'host' && G.tick % 6 === 0) {
    const arr = G.flock.map(p => p.alive ? [Math.round(p.x), Math.round(p.y), p.st, +p.dir.toFixed(2)] : 0);
    G.net.send({ k: 'flock', p: arr, t: Math.round(G.timeLeft) });
  }
  if (G.tick % 6 === 0) updateHUD();
}

/* ---------------- network handling ---------------- */
function handleMsg(m) {
  if (!m || !m.k) return;
  G.lastPeer = now();

  switch (m.k) {
    case 'host':
      if (G.role === 'guest' && G.screen === 'lobby') {
        G.net.send({ k: 'join' });
        setLobbyHint('found him. starting…');
      }
      break;

    case 'join':
      if (G.role === 'host' && G.screen === 'lobby') {
        G.peerHere = true;
        setLobbyHint('they are in. starting…');
        if (!G._startT) {
          G._startT = setTimeout(() => {
            if (G.screen === 'lobby') { startPlay(); beginOnlineRound(true); }
          }, 900);
        }
      }
      break;

    case 'start':
      if (G.role === 'guest') {
        G.sess = m.sess; G.round = m.round || 1;
        startPlay();
        newRound(m.seed, [m.spawns[1], m.spawns[0]]);
      }
      break;

    case 'st': {
      const t = G.them;
      if (!t) break;
      t.rx = m.x; t.ry = m.y; t.rd = m.d; t.gun = !!m.g;
      t.sus = m.s; t.crumbs = m.c;
      if (typeof m.w === 'number') t.weapon = m.w;
      if (m.lk) t.look = m.lk;
      t.peckAnim = !!m.pk;
      t.moving = !!m.mv;
      t.flying = !!m.f;
      t.flyT = m.ft || 0;
      if (m.tl) t.tellT = Math.max(t.tellT || 0, 0.2);
      t.x = m.x; t.y = m.y;
      t.dir = m.d;
      break;
    }

    case 'flock':
      if (G.role === 'guest' && m.p) {
        for (let i = 0; i < m.p.length; i++) {
          const d = m.p[i];
          if (!G.flock[i]) continue;
          if (d === 0) { G.flock[i].alive = false; continue; }
          const p = G.flock[i];
          p.x = d[0]; p.y = d[1]; p.st = d[2]; p.dir = d[3];
          p.alive = true;
        }
        if (typeof m.t === 'number') G.timeLeft = m.t;
      }
      break;

    case 'ev':
      handleEvent(m);
      break;

    case 'end':
      if (G.screen === 'play') {
        G.running = false;
        if (m.winner === 'me') { G.theirWins++; Sound.lose(); }
        else if (m.winner === 'them') { G.myWins++; Sound.win(); }
        G.endInfo = { winner: m.winner, reason: m.reason };
        showEndScreen(m.winner, m.reason);
      }
      break;

    case 'rematch':
      if (G.role === 'host' && G.screen === 'end') { /* guest ready */ G.guestReady = true; }
      break;
  }
}

function handleEvent(m) {
  const e = m.e;
  if (e === 'shot') {
    const w = WEAPONS[m.w || 0] || WEAPONS[0];
    if (w.id === 'mg') Sound.mg(); else if (w.id === 'shotgun') Sound.boom(); else Sound.shot();
    addFx({ t: 'tracer', x: m.x, y: m.y, tx: m.tx, ty: m.ty, life: 0.45 });
    addFx({ t: 'flash', x: m.x, y: m.y, life: 0.12, dir: Math.atan2(m.ty - m.y, m.tx - m.x) });
    scareFlock(m.x, m.y, w.flock);
    // gunfire gives them away for two whole seconds: a blip on your map, a
    // ring on the roof, and a halo on the bird itself
    const tg = G.them;
    if (tg) { tg.tellT = 2.0; tg.tellX = m.x; tg.tellY = m.y; }
    if (!G.gunTell || now() - G.gunTell.t > 0.35) {
      G.gunTell = { x: m.x, y: m.y, t: now() };
      addFx({ t: 'ring', x: m.x, y: m.y, r: 6, max: 150, life: 0.6, color: '#ff9a6a' });
    } else { G.gunTell.x = m.x; G.gunTell.y = m.y; G.gunTell.t = now(); }
  } else if (e === 'aihit') {
    if (G.flock[m.i]) { G.flock[m.i].alive = false; }
    addFx({ t: 'feathers', x: m.x, y: m.y, life: 0.8, n: 9 });
    Sound.hit();
    scareFlock(m.x, m.y, 300);
  } else if (e === 'crumb') {
    G.crumbs.push({ x: m.x, y: m.y, life: 6, born: now() });
    addFx({ t: 'crumbs', x: m.x, y: m.y, life: 0.6 });
  } else if (e === 'kill') {
    if (G.role === 'host' && G.running) {
      if (G.me) G.me.alive = false;
      endRound(m.w, 'kill');
    }
  } else if (e === 'spotted') {
    const t = G.them;
    if (t) { t.spookT = 1.1; }
    addFx({ t: 'ring', x: m.x, y: m.y, r: 8, max: 200, life: 1.0, color: '#e4572e' });
    addFx({ t: 'ping', x: m.x, y: m.y, life: 2.6, color: '#e4572e' });
    G.spot = { x: m.x, y: m.y, t: now() };
    Sound.squawk();
    toast('you heard them — they are twitching');
  } else if (e === 'spook') {
    const t = G.them;
    if (t) { t.spookT = 1.1; addFx({ t: 'ring', x: t.x, y: t.y, r: 8, max: 120, life: 0.7, color: '#ffd166' }); Sound.squawk(); }
  }
}
