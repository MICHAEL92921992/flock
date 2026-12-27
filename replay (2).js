'use strict';

/* replay.js — the round as the other player watched it.
   Read-only over G.rec: game.js records 20 samples a second of both birds, the
   flock at 3 a second, and the moments worth pointing at. The camera follows the
   opponent, so what you see is the roof from their side of it, with the tell
   that gave you away drawn exactly as their screen drew it. */

const RP = {
  on: false, t: 0, t0: 0, t1: 1, dur: 1, pause: false, raf: 0,
  cv: null, g: null, dpr: 1, give: null, speed: 1.7, cap: '', last: 0, empty: false
};

function rpRow(a) {
  return { x: a[1], y: a[2], dir: a[3], gun: a[4], sus: a[5], fly: a[6], tell: a[7] };
}

function rpSample(arr, t) {
  if (!arr || !arr.length) return null;
  const n = arr.length;
  if (t <= arr[0][0]) return rpRow(arr[0]);
  if (t >= arr[n - 1][0]) return rpRow(arr[n - 1]);
  let lo = 0, hi = n - 1;
  while (hi - lo > 1) {
    const m = (lo + hi) >> 1;
    if (arr[m][0] <= t) lo = m; else hi = m;
  }
  const a = arr[lo], b = arr[hi];
  const k = (t - a[0]) / Math.max(1e-4, b[0] - a[0]);
  return {
    x: a[1] + (b[1] - a[1]) * k,
    y: a[2] + (b[2] - a[2]) * k,
    dir: a[3] + angDiff(b[3], a[3]) * k,
    gun: a[4], sus: a[5] + (b[5] - a[5]) * k, fly: a[6], tell: a[7]
  };
}

function rpFlock(t) {
  const F = (G.rec && G.rec.flock) || [];
  let best = null;
  for (let i = 0; i < F.length; i++) { if (F[i][0] <= t) best = F[i]; else break; }
  return best ? best[1] : null;
}

/* ---------------- open / close ---------------- */
function openReplay() {
  const el = document.getElementById('replay');
  if (!el) return;
  const R = G.rec;
  const dur = (R && R.mine && R.mine.length) ? R.mine[R.mine.length - 1][0] : 0;

  RP.on = true;
  RP.pause = false;
  RP.empty = dur < 2.5;
  RP.cv = document.getElementById('rpCv');
  RP.g = RP.cv ? RP.cv.getContext('2d') : null;
  rpResize();

  let peak = null;
  if (R && R.mine) for (const r of R.mine) if (!peak || r[5] > peak[5]) peak = r;
  RP.give = (peak && peak[5] >= 55) ? peak[0] : null;

  RP.dur = dur;
  if (RP.give !== null) {
    RP.t0 = Math.max(0, RP.give - 12);
    RP.t1 = Math.min(dur, RP.give + 7);
  } else {
    RP.t0 = Math.max(0, dur - 16);
    RP.t1 = dur;
  }
  if (RP.t1 - RP.t0 < 4) { RP.t0 = Math.max(0, dur - 12); RP.t1 = dur; }
  RP.t = RP.t0;

  const title = document.getElementById('rpTitle');
  if (title) title.textContent = RP.empty ? 'how they saw it' : (RP.give !== null ? 'the moment you stood out' : 'you, from their side');

  el.classList.remove('hidden');
  requestAnimationFrame(rpResize);
  rpCapSet(RP.empty ? 'this round ended before there was anything to watch' : '');
  if (RP.raf) cancelAnimationFrame(RP.raf);
  RP.last = 0;
  if (!RP.empty) RP.raf = requestAnimationFrame(rpLoop);
  else rpDraw();
}

function closeReplay() {
  RP.on = false;
  if (RP.raf) { cancelAnimationFrame(RP.raf); RP.raf = 0; }
  const el = document.getElementById('replay');
  if (el) el.classList.add('hidden');
}

function replayAgain() {
  RP.t = RP.t0;
  RP.pause = false;
  RP.last = 0;
  if (!RP.raf && !RP.empty) RP.raf = requestAnimationFrame(rpLoop);
}

/* the canvas fills its stage; the backing store follows the CSS box, so a
   resize (or a stage that had no size yet when the overlay opened) is caught
   on the next frame instead of leaving a postage stamp in the corner */
function rpResize() {
  const cv = RP.cv;
  if (!cv) return;
  const w = cv.clientWidth, h = cv.clientHeight;
  if (w < 40 || h < 40) return;
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  if (Math.abs(cv.width - w * dpr) > 2 || Math.abs(cv.height - h * dpr) > 2) {
    cv.width = Math.floor(w * dpr);
    cv.height = Math.floor(h * dpr);
  }
  RP.dpr = dpr;
}

/* ---------------- loop ---------------- */
function rpLoop(ts) {
  if (!RP.on) return;
  const dt = RP.last ? Math.min(0.1, (ts - RP.last) / 1000) : 0;
  RP.last = ts;
  if (!RP.pause) {
    const nearGive = RP.give !== null && RP.t > RP.give - 1.4 && RP.t < RP.give + 1.1;
    RP.t += dt * (nearGive ? 0.42 : RP.speed);
    if (RP.t >= RP.t1) { RP.t = RP.t1; RP.pause = true; }
  }
  rpDraw();
  if (RP.on) RP.raf = requestAnimationFrame(rpLoop);
}

/* ---------------- drawing ---------------- */
function rpBird(g, X, Y, dir, look, s, o) {
  o = o || {};
  const pal = PALETTE[((look && look.p) || 0) % PALETTE.length];
  g.save();
  g.translate(X, Y);
  g.fillStyle = 'rgba(50,20,8,.3)';
  g.beginPath(); g.ellipse(3 * s, 7 * s, 13 * s, 7 * s, 0, 0, 7); g.fill();
  if (o.fly) g.translate(0, -16 * s);
  g.rotate(dir + Math.PI / 2);

  g.fillStyle = pal.wing;
  g.beginPath(); g.moveTo(-6 * s, 10 * s); g.lineTo(0, 24 * s); g.lineTo(6 * s, 10 * s); g.closePath(); g.fill();
  const ws = o.fly ? 1.85 : 1;
  g.beginPath(); g.ellipse(-8 * s * ws, 1 * s, 4.6 * s, 10 * s, -0.16, 0, 7); g.fill();
  g.beginPath(); g.ellipse(8 * s * ws, 1 * s, 4.6 * s, 10 * s, 0.16, 0, 7); g.fill();

  g.fillStyle = pal.body;
  g.beginPath(); g.ellipse(0, 0, 12.4 * s, 16.6 * s, 0, 0, 7); g.fill();
  g.strokeStyle = 'rgba(26,20,28,.5)'; g.lineWidth = Math.max(1, 1.7 * s); g.stroke();

  g.fillStyle = pal.head;
  g.beginPath(); g.arc(0, -13 * s, 8.1 * s, 0, 7); g.fill();
  g.strokeStyle = 'rgba(26,20,28,.45)'; g.lineWidth = Math.max(0.8, 1.5 * s); g.stroke();

  g.fillStyle = pal.neck; g.globalAlpha = 0.5;
  g.beginPath(); g.ellipse(0, -7 * s, 5.4 * s, 3.4 * s, 0, 0, 7); g.fill();
  g.globalAlpha = 1;

  g.fillStyle = '#e8a24a';
  g.beginPath(); g.moveTo(0, -19 * s); g.lineTo(-2.6 * s, -25.5 * s); g.lineTo(2.6 * s, -25.5 * s); g.closePath(); g.fill();

  g.fillStyle = '#20242c';
  g.beginPath(); g.arc(-3.4 * s, -15.4 * s, 1.5 * s, 0, 7); g.fill();
  g.beginPath(); g.arc(3.4 * s, -15.4 * s, 1.5 * s, 0, 7); g.fill();

  if (o.gun) {
    g.fillStyle = '#15161a';
    g.beginPath();
    if (g.roundRect) g.roundRect(-6.2 * s, -17.6 * s, 12.4 * s, 4.6 * s, 1.6 * s);
    else g.rect(-6.2 * s, -17.6 * s, 12.4 * s, 4.6 * s);
    g.fill();
  }
  g.restore();
}

function rpLabel(g, X, Y, txt, col, s) {
  g.save();
  g.font = '800 ' + Math.max(8, 10 * s) + 'px system-ui,sans-serif';
  g.textAlign = 'center';
  g.fillStyle = 'rgba(10,7,5,.55)';
  const w = g.measureText(txt).width + 10;
  if (g.roundRect) { g.beginPath(); g.roundRect(X - w / 2, Y - 8, w, 14, 7); g.fill(); }
  g.fillStyle = col;
  g.fillText(txt, X, Y + 2);
  g.restore();
}

function rpDraw() {
  const cv = RP.cv, g = RP.g;
  if (!cv || !g) return;
  rpResize();
  const W = cv.width / RP.dpr, H = cv.height / RP.dpr;
  g.setTransform(RP.dpr, 0, 0, RP.dpr, 0, 0);
  g.clearRect(0, 0, W, H);
  g.fillStyle = '#140c08';
  g.fillRect(0, 0, W, H);
  if (RP.empty) {
    g.fillStyle = 'rgba(255,255,255,.35)';
    g.font = '600 13px system-ui,sans-serif';
    g.textAlign = 'center';
    g.fillText('no round to replay', W / 2, H / 2);
    return;
  }

  const R = G.rec;
  const t = RP.t;
  const me = rpSample(R.mine, t);
  const th = rpSample(R.theirs, t);
  if (!me) return;

  /* camera: theirs, pulled just enough to keep you in the frame */
  let cx, cy, vw;
  if (th) {
    const dx = me.x - th.x, dy = me.y - th.y;
    vw = Math.max(340, Math.abs(dx) * 2.5, Math.abs(dy) * 2.5);
    cx = th.x + dx * 0.42;
    cy = th.y + dy * 0.42;
  } else { vw = 400; cx = me.x; cy = me.y; }
  const vh = vw * (H / W);
  cx = clamp(cx, Math.min(vw / 2, 360), Math.max(720 - vw / 2, 360));
  cy = clamp(cy, Math.min(vh / 2, 725), Math.max(1450 - vh / 2, 725));
  const s = W / vw;
  const X = x => (x - cx) * s + W / 2;
  const Y = y => (y - cy) * s + H / 2;

  /* the roof */
  if (roofCache) g.drawImage(roofCache, cx - vw / 2, cy - vh / 2, vw, vh, 0, 0, W, H);
  else { g.fillStyle = '#a25b3e'; g.fillRect(0, 0, W, H); }

  /* the playable slab, so it reads as the same roof */
  g.save();
  g.strokeStyle = 'rgba(30,15,8,.45)';
  g.lineWidth = Math.max(3, 20 * s);
  g.strokeRect(X(PLAY.x0), Y(PLAY.y0), (PLAY.x1 - PLAY.x0) * s, (PLAY.y1 - PLAY.y0) * s);
  g.restore();

  /* props */
  for (const o of G.obs) {
    if (o.t === 'c') {
      g.fillStyle = 'rgba(40,15,5,.28)';
      g.beginPath(); g.ellipse(X(o.x) + 5, Y(o.y) + 6, o.r * s, o.r * s, 0, 0, 7); g.fill();
      g.fillStyle = '#7e8891';
      g.beginPath(); g.arc(X(o.x), Y(o.y), o.r * s, 0, 7); g.fill();
      g.strokeStyle = 'rgba(255,255,255,.16)'; g.lineWidth = Math.max(1, 3 * s);
      g.beginPath(); g.arc(X(o.x), Y(o.y), (o.r - 8) * s, 0, 7); g.stroke();
    } else {
      g.fillStyle = 'rgba(40,15,5,.26)';
      g.fillRect(X(o.x) + 4, Y(o.y) + 5, o.w * s, o.h * s);
      g.fillStyle = o.kind === 'chimney' ? '#8d5a44' : o.kind === 'ac' ? '#a8b0b6' : o.kind === 'vent' ? '#6f6a63' : '#5f7d88';
      g.fillRect(X(o.x), Y(o.y), o.w * s, o.h * s);
    }
  }

  /* the flock: the thing you were hiding in */
  const pts = rpFlock(t);
  if (pts) {
    g.fillStyle = 'rgba(215,220,230,.55)';
    for (let i = 0; i < pts.length; i += 2) {
      g.beginPath();
      g.ellipse(X(pts[i]), Y(pts[i + 1]), 7 * s, 9 * s, 0, 0, 7);
      g.fill();
    }
  }

  /* their cone of view: what their screen was pointed at */
  if (th) {
    const px0 = X(th.x), py0 = Y(th.y);
    const a0 = th.dir - 0.52, a1 = th.dir + 0.52;
    const rad = Math.min(W, H) * 0.62;
    const grd = g.createRadialGradient(px0, py0, 4, px0, py0, rad);
    grd.addColorStop(0, 'rgba(255,240,210,.22)');
    grd.addColorStop(1, 'rgba(255,240,210,0)');
    g.save();
    g.fillStyle = grd;
    g.beginPath();
    g.moveTo(px0, py0);
    g.arc(px0, py0, rad, a0, a1);
    g.closePath();
    g.fill();
    g.restore();
  }

  /* events near this instant */
  for (const e of R.ev) {
    const age = t - e[0];
    if (age < 0 || age > 0.55) continue;
    const k = 1 - age / 0.55;
    const ex = X(e[2]), ey = Y(e[3]);
    if (e[1] === 'shot' || e[1] === 'spook') {
      g.save();
      g.globalAlpha = k;
      g.strokeStyle = e[1] === 'shot' ? '#ffd166' : '#e4572e';
      g.lineWidth = 2.5;
      g.beginPath(); g.arc(ex, ey, (10 + (1 - k) * 46) * s, 0, 7); g.stroke();
      g.fillStyle = e[1] === 'shot' ? '#fff2c8' : '#ff8a63';
      g.beginPath(); g.arc(ex, ey, 4 * s * (1 + k), 0, 7); g.fill();
      g.restore();
    } else if (e[1] === 'fly') {
      g.save();
      g.globalAlpha = k * 0.8;
      g.strokeStyle = '#9be3ff';
      g.lineWidth = 2;
      g.beginPath(); g.arc(ex, ey, (12 + (1 - k) * 40) * s, 0, 7); g.stroke();
      g.restore();
    }
  }

  /* the other player's bird */
  if (th) {
    rpBird(g, X(th.x), Y(th.y), th.dir, G.them && G.them.look, s * 1.05, { gun: !!th.gun, fly: !!th.fly });
    rpLabel(g, X(th.x), Y(th.y) + 34 * s, 'them', 'rgba(255,196,107,.95)', s);
  }

  /* you, exactly as their screen showed you */
  const sus = me.sus || 0;
  const X0 = X(me.x), Y0 = Y(me.y);
  if (me.tell) {
    g.save();
    const rg = g.createRadialGradient(X0, Y0, 2, X0, Y0, 46 * s);
    rg.addColorStop(0, 'rgba(255,120,50,.8)');
    rg.addColorStop(1, 'rgba(255,120,50,0)');
    g.fillStyle = rg;
    g.beginPath(); g.arc(X0, Y0, 46 * s, 0, 7); g.fill();
    g.restore();
  }
  rpBird(g, X0, Y0, me.dir, G.me && G.me.look, s * 1.05, { gun: !!me.gun, fly: !!me.fly });
  if (me.fly) {
    g.save();
    g.strokeStyle = 'rgba(155,227,255,.9)';
    g.lineWidth = 2;
    g.beginPath(); g.arc(X0, Y0, (30 + Math.sin(t * 9) * 3) * s, 0, 7); g.stroke();
    g.restore();
  }
  if (sus >= 70 || me.tell) {
    const col = me.fly ? '#9be3ff' : me.tell ? '#ff7a52' : sus >= 88 ? '#e4572e' : '#ffd166';
    const pulse = 0.55 + Math.sin(t * 8) * 0.35;
    g.save();
    g.globalAlpha = pulse;
    g.strokeStyle = col;
    g.lineWidth = 2.5;
    g.beginPath(); g.arc(X0, Y0, (30 + Math.sin(t * 8) * 3) * s, 0, 7); g.stroke();
    g.globalAlpha = Math.min(1, pulse + 0.2);
    g.fillStyle = col;
    g.font = '900 ' + Math.max(14, 26 * s) + 'px system-ui,sans-serif';
    g.textAlign = 'center';
    g.fillText('!', X0, Y0 - 34 * s);
    g.restore();
  }
  /* a quiet ring so you can always find yourself on their roof */
  g.save();
  g.strokeStyle = 'rgba(255,255,255,.42)';
  g.lineWidth = 1.5;
  g.setLineDash([4, 5]);
  g.beginPath(); g.arc(X0, Y0, 34 * s, 0, 7); g.stroke();
  g.restore();
  rpLabel(g, X0, Y0 + 40 * s, 'you', 'rgba(255,255,255,.95)', s);

  /* frame edge, like a screen */
  g.save();
  g.strokeStyle = 'rgba(255,255,255,.10)';
  g.lineWidth = 2;
  g.strokeRect(1, 1, W - 2, H - 2);
  g.restore();

  /* readouts */
  const prog = document.getElementById('rpProg');
  if (prog) prog.style.width = Math.max(0, Math.min(100, (t - RP.t0) / Math.max(0.01, RP.t1 - RP.t0) * 100)) + '%';
  const tm = document.getElementById('rpTime');
  if (tm) {
    const mm = Math.floor(t / 60), ss = Math.floor(t % 60);
    tm.textContent = mm + ':' + String(ss).padStart(2, '0') + ' / ' + Math.floor(RP.t1 / 60) + ':' + String(Math.floor(RP.t1 % 60)).padStart(2, '0');
  }
  rpCapSet(rpCaption(t));
}

function rpCaption(t) {
  const R = G.rec;
  const near = (k, w) => R.ev.some(e => e[1] === k && Math.abs(e[0] - t) < w);
  if (RP.give !== null && Math.abs(t - RP.give) < 1.1) return 'this is the moment you gave yourself away';
  if (near('shot', 0.5)) return 'you fired - the shot lights you up for two seconds';
  if (near('fly', 0.6)) return 'you took off: fast, but the whole roof can see you';
  if (near('spook', 0.7)) return 'too twitchy - the roof pointed straight at you';
  if (t >= RP.t1 - 1.5) return 'that is what they were looking at';
  if (RP.give !== null && t < RP.give) return 'you, from their side of the roof';
  return 'you, from their side of the roof';
}

function rpCapSet(txt) {
  if (txt === RP.cap) return;
  RP.cap = txt;
  const el = document.getElementById('rpCap');
  if (el) el.textContent = txt;
}

window.addEventListener('resize', () => { if (RP.on) { rpResize(); rpDraw(); } });
