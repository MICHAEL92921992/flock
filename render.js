'use strict';

/* ---------------- canvas + view ---------------- */
const cv = document.getElementById('cv');
const ctx = cv.getContext('2d');
let VIEW = { s: 1, ox: 0, oy: 0 };
let roofCache = null;

function fit() {
  const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
  const w = window.innerWidth, h = window.innerHeight;
  cv.width = Math.floor(w * dpr);
  cv.height = Math.floor(h * dpr);
  cv.style.width = w + 'px';
  cv.style.height = h + 'px';
  const s = Math.min(w / W, h / H);
  VIEW = { s: s * dpr, ox: (w * dpr - W * s * dpr) / 2, oy: (h * dpr - H * s * dpr) / 2, cssScale: s, cssOx: (w - W * s) / 2, cssOy: (h - H * s) / 2 };
}
window.addEventListener('resize', fit);

function toWorld(cx, cy) {
  if (window.R3D && R3D.ready) { const w = R3D.toWorld(cx, cy); if (w) return w; }
  const r = cv.getBoundingClientRect();
  const x = (cx - r.left - VIEW.cssOx) / VIEW.cssScale;
  const y = (cy - r.top - VIEW.cssOy) / VIEW.cssScale;
  return { x, y };
}

/* ---------------- roof texture ---------------- */
function buildRoof() {
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const g = c.getContext('2d');

  const grad = g.createLinearGradient(0, 0, W * 0.4, H);
  grad.addColorStop(0, '#b06445');
  grad.addColorStop(0.5, '#a25b3e');
  grad.addColorStop(1, '#8e4d35');
  g.fillStyle = grad;
  g.fillRect(0, 0, W, H);

  // tiles
  const th = 44, tw = 74;
  for (let y = 0, row = 0; y < H + th; y += th, row++) {
    const off = (row % 2) * (tw / 2);
    for (let x = -tw; x < W + tw; x += tw) {
      const v = (Math.sin(x * 12.9898 + y * 78.233) * 43758.5453) % 1;
      const a = 0.05 + Math.abs(v) * 0.07;
      g.fillStyle = v > 0 ? `rgba(255,225,200,${a * 0.55})` : `rgba(60,25,10,${a})`;
      g.fillRect(x + off + 1, y + 1, tw - 2, th - 2);
      g.strokeStyle = 'rgba(70,30,15,.26)';
      g.lineWidth = 1.4;
      g.beginPath();
      g.moveTo(x + off, y + th);
      g.lineTo(x + off + tw, y + th);
      g.stroke();
      g.strokeStyle = 'rgba(70,30,15,.16)';
      g.beginPath();
      g.moveTo(x + off, y);
      g.lineTo(x + off, y + th);
      g.stroke();
    }
  }
  // worn patches
  for (let i = 0; i < 22; i++) {
    const x = Math.random() * W, y = Math.random() * H, r = 30 + Math.random() * 90;
    const rg = g.createRadialGradient(x, y, 0, x, y, r);
    rg.addColorStop(0, 'rgba(255,235,210,.07)');
    rg.addColorStop(1, 'rgba(255,235,210,0)');
    g.fillStyle = rg;
    g.beginPath(); g.arc(x, y, r, 0, 7); g.fill();
  }
  const light = g.createLinearGradient(0, 0, W * 0.9, H);
  light.addColorStop(0, 'rgba(255,214,170,.16)');
  light.addColorStop(0.45, 'rgba(255,214,170,0)');
  light.addColorStop(1, 'rgba(40,12,0,.16)');
  g.fillStyle = light;
  g.fillRect(0, 0, W, H);
  roofCache = c;
}

function shadowRect(g, x, y, w, h, r) {
  g.save();
  g.fillStyle = 'rgba(40,15,5,.28)';
  g.beginPath();
  if (g.roundRect) g.roundRect(x + 9, y + 12, w, h, r || 6); else g.rect(x + 9, y + 12, w, h);
  g.fill();
  g.restore();
}

function drawObstacle(o) {
  const g = ctx;
  if (o.t === 'c') {
    g.save();
    g.fillStyle = 'rgba(40,15,5,.28)';
    g.beginPath(); g.arc(o.x + 10, o.y + 14, o.r, 0, 7); g.fill();
    const rg = g.createRadialGradient(o.x - o.r * 0.35, o.y - o.r * 0.4, 4, o.x, o.y, o.r);
    rg.addColorStop(0, '#9aa3ab'); rg.addColorStop(0.65, '#7e8891'); rg.addColorStop(1, '#606a73');
    g.fillStyle = rg;
    g.beginPath(); g.arc(o.x, o.y, o.r, 0, 7); g.fill();
    g.strokeStyle = 'rgba(255,255,255,.18)'; g.lineWidth = 3;
    g.beginPath(); g.arc(o.x, o.y, o.r - 8, 0, 7); g.stroke();
    g.strokeStyle = 'rgba(30,40,50,.25)'; g.lineWidth = 2;
    g.beginPath(); g.arc(o.x, o.y, o.r - 22, 0, 7); g.stroke();
    g.fillStyle = 'rgba(255,255,255,.10)';
    g.beginPath(); g.ellipse(o.x - o.r * 0.3, o.y - o.r * 0.42, o.r * 0.42, o.r * 0.22, -0.5, 0, 7); g.fill();
    g.restore();
    return;
  }
  const { x, y, w, h } = o;
  shadowRect(g, x, y, w, h, 6);
  if (o.kind === 'chimney') {
    g.fillStyle = '#8d5a44';
    g.beginPath(); g.roundRect ? g.roundRect(x, y, w, h, 5) : g.rect(x, y, w, h); g.fill();
    g.fillStyle = '#a06a52';
    g.fillRect(x + 4, y + 4, w - 8, h * 0.35);
    g.strokeStyle = 'rgba(60,25,10,.35)'; g.lineWidth = 1.6;
    for (let by = y + 14; by < y + h; by += 14) {
      g.beginPath(); g.moveTo(x + 2, by); g.lineTo(x + w - 2, by); g.stroke();
    }
    g.fillStyle = '#3a1e12';
    g.fillRect(x + w * 0.22, y + h * 0.18, w * 0.56, h * 0.3);
  } else if (o.kind === 'ac') {
    g.fillStyle = '#a8b0b6';
    g.beginPath(); g.roundRect ? g.roundRect(x, y, w, h, 8) : g.rect(x, y, w, h); g.fill();
    g.fillStyle = '#c3cad0';
    g.fillRect(x + 4, y + 4, w - 8, h * 0.3);
    g.strokeStyle = 'rgba(60,70,80,.35)'; g.lineWidth = 2;
    for (let bx = x + 10; bx < x + w - 8; bx += 9) {
      g.beginPath(); g.moveTo(bx, y + h * 0.42); g.lineTo(bx, y + h - 8); g.stroke();
    }
  } else if (o.kind === 'vent') {
    g.fillStyle = '#6f6a63';
    g.beginPath(); g.roundRect ? g.roundRect(x, y, w, h, 4) : g.rect(x, y, w, h); g.fill();
    g.strokeStyle = 'rgba(20,15,10,.5)'; g.lineWidth = 2;
    for (let by = y + 10; by < y + h - 6; by += 9) {
      g.beginPath(); g.moveTo(x + 6, by); g.lineTo(x + w - 6, by); g.stroke();
    }
  } else {
    g.fillStyle = '#5f7d88';
    g.beginPath(); g.roundRect ? g.roundRect(x, y, w, h, 4) : g.rect(x, y, w, h); g.fill();
    g.fillStyle = 'rgba(190,225,235,.35)';
    g.beginPath(); g.moveTo(x + 8, y + h - 8); g.lineTo(x + w * 0.55, y + 6); g.lineTo(x + w * 0.8, y + 6); g.lineTo(x + 26, y + h - 8); g.fill();
    g.strokeStyle = 'rgba(255,255,255,.35)'; g.lineWidth = 2;
    g.strokeRect(x + 2, y + 2, w - 4, h - 4);
  }
}

/* ---------------- pigeon ---------------- */
function drawPigeon(p, t, opts) {
  opts = opts || {};
  const g = ctx;
  const pal = PALETTE[p.ci % PALETTE.length];
  const sc = (p.size || 1) * (opts.scale || 1);
  const px = opts.px !== undefined ? opts.px : p.x;
  const py = opts.py !== undefined ? opts.py : p.y;
  const peck = (p.st === 2 || opts.pecking) && !p.flying;
  const hop = p.st === 3;
  const flap = p.st === 4 || !!p.flying;
  const fly = !!p.flying;
  const bob = hop ? Math.abs(Math.sin(p.ph * 22)) * -5 : 0;
  const peckAmt = peck ? (Math.sin(p.ph * 9) * 0.5 + 0.5) : 0;

  g.save();
  g.translate(px, py);

  // shadow: further away and softer when the bird is up
  g.save();
  g.fillStyle = fly ? 'rgba(50,20,8,.2)' : 'rgba(50,20,8,.3)';
  g.beginPath();
  g.ellipse(3, 7 - bob * 0.5 + (fly ? 10 : 0), (fly ? 17 : 13) * sc, (fly ? 9 : 7) * sc, 0, 0, 7);
  g.fill();
  g.restore();

  g.translate(0, bob - (fly ? 26 : 0));
  g.rotate(p.dir + Math.PI / 2);

  const wob = (p.moving && !peck) ? Math.sin(p.ph * 11) * 0.13 : 0;
  g.rotate(wob);

  // tail
  g.fillStyle = pal.wing;
  g.beginPath();
  g.moveTo(-6 * sc, 10 * sc);
  g.lineTo(0, 24 * sc);
  g.lineTo(6 * sc, 10 * sc);
  g.closePath();
  g.fill();

  // body
  const bg = g.createLinearGradient(-10 * sc, -10 * sc, 10 * sc, 12 * sc);
  bg.addColorStop(0, pal.head);
  bg.addColorStop(0.55, pal.body);
  bg.addColorStop(1, pal.wing);
  g.fillStyle = bg;
  g.beginPath();
  g.ellipse(0, 0, 12.4 * sc, 16.6 * sc, 0, 0, 7);
  g.fill();
  g.strokeStyle = 'rgba(26,20,28,.5)';
  g.lineWidth = 1.7;
  g.stroke();

  // wings
  g.fillStyle = pal.wing;
  const wingSpread = flap ? 1.55 : 1;
  g.beginPath(); g.ellipse(-8 * sc * wingSpread, 1 * sc, 4.6 * sc, 10 * sc, -0.16, 0, 7); g.fill();
  g.beginPath(); g.ellipse(8 * sc * wingSpread, 1 * sc, 4.6 * sc, 10 * sc, 0.16, 0, 7); g.fill();

  // wing bars
  g.strokeStyle = 'rgba(30,35,45,.35)';
  g.lineWidth = 1.4;
  g.beginPath(); g.moveTo(-10 * sc, -2 * sc); g.lineTo(-6 * sc, 6 * sc); g.stroke();
  g.beginPath(); g.moveTo(10 * sc, -2 * sc); g.lineTo(6 * sc, 6 * sc); g.stroke();

  // head
  const hy = -13 * sc - peckAmt * 3 * sc;
  g.fillStyle = pal.head;
  g.beginPath(); g.arc(0, hy, 8.1 * sc, 0, 7); g.fill();
  g.strokeStyle = 'rgba(26,20,28,.45)';
  g.lineWidth = 1.5;
  g.stroke();
  // neck sheen
  g.fillStyle = pal.neck;
  g.globalAlpha = 0.5;
  g.beginPath(); g.ellipse(0, hy + 6 * sc, 5.4 * sc, 3.4 * sc, 0, 0, 7); g.fill();
  g.globalAlpha = 1;

  // beak
  g.fillStyle = '#e8a24a';
  g.beginPath();
  g.moveTo(0, hy - 6 * sc);
  g.lineTo(-2.6 * sc, hy - 12.5 * sc);
  g.lineTo(2.6 * sc, hy - 12.5 * sc);
  g.closePath(); g.fill();

  // eyes
  g.fillStyle = '#20242c';
  g.beginPath(); g.arc(-3.4 * sc, hy - 2.4 * sc, 1.5 * sc, 0, 7); g.fill();
  g.beginPath(); g.arc(3.4 * sc, hy - 2.4 * sc, 1.5 * sc, 0, 7); g.fill();

  // sunglasses (gun up, or still warm from a shot)
  if (p.gun || (p.tellT || 0) > 0) {
    g.fillStyle = '#15161a';
    g.beginPath();
    if (g.roundRect) g.roundRect(-6.2 * sc, hy - 4.6 * sc, 12.4 * sc, 4.6 * sc, 1.6 * sc);
    else g.rect(-6.2 * sc, hy - 4.6 * sc, 12.4 * sc, 4.6 * sc);
    g.fill();
    g.fillStyle = 'rgba(255,255,255,.5)';
    g.fillRect(-5 * sc, hy - 3.8 * sc, 2.4 * sc, 1 * sc);
  }

  g.restore();

  // own marker
  if (opts.mine) {
    g.save();
    g.strokeStyle = 'rgba(255,255,255,.32)';
    g.lineWidth = 2;
    g.setLineDash([4, 5]);
    g.beginPath(); g.arc(px, py + 6, 20 * sc, 0, 7); g.stroke();
    g.restore();
  }

  /* the tell, and it is the same on both screens: once a bird is that twitchy
     the roof points at it. Firing adds a hot halo for two seconds. */
  const tellHot = (p.tellT || 0) > 0;
  if (tellHot) {
    g.save();
    g.globalAlpha = 0.55 + Math.sin(t * 22) * 0.2;
    const rg = g.createRadialGradient(px, py, 2, px, py, 40 * sc);
    rg.addColorStop(0, 'rgba(255,120,50,.75)');
    rg.addColorStop(1, 'rgba(255,120,50,0)');
    g.fillStyle = rg;
    g.beginPath(); g.arc(px, py, 40 * sc, 0, 7); g.fill();
    g.restore();
  }
  const sus = opts.sus || 0;
  if (sus >= 70) {
    const a = 0.5 + Math.sin(t * 8) * 0.4;
    const hot = sus >= 88;
    g.save();
    g.globalAlpha = a;
    g.strokeStyle = hot ? '#e4572e' : '#ffd166';
    g.lineWidth = 2.5;
    g.beginPath(); g.arc(px, py, (26 + Math.sin(t * 8) * 3) * sc, 0, 7); g.stroke();
    g.fillStyle = hot ? '#ff7a52' : '#ffd166';
    g.font = 'bold 22px system-ui,sans-serif';
    g.textAlign = 'center';
    g.fillText('!', px, py - 30 * sc);
    g.restore();
  }
}

/* ---------------- render ---------------- */
function render() {
  if (window.R3D && R3D.ready) { R3D.frame(); return; }
  if (!roofCache) buildRoof();
  const g = ctx;
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.fillStyle = '#0e0a08';
  g.fillRect(0, 0, cv.width, cv.height);

  g.setTransform(VIEW.s, 0, 0, VIEW.s, VIEW.ox, VIEW.oy);
  g.save();
  g.beginPath();
  g.rect(0, 0, W, H);
  g.clip();

  if (G.screen !== 'play') {
    // menu backdrop: dim roof
    g.globalAlpha = 0.5;
    g.drawImage(roofCache, 0, 0);
    g.globalAlpha = 1;
    g.restore();
    return;
  }

  // beyond the roof: night void
  g.fillStyle = '#140c08';
  g.fillRect(0, 0, W, H);

  const OUT = { x0: 16, y0: PLAY.y0 - 40, x1: W - 16, y1: PLAY.y1 + 26 };
  const oW = OUT.x1 - OUT.x0, oH = OUT.y1 - OUT.y0;

  g.save();
  g.beginPath();
  if (g.roundRect) g.roundRect(OUT.x0, OUT.y0, oW, oH, 10); else g.rect(OUT.x0, OUT.y0, oW, oH);
  g.clip();
  g.drawImage(roofCache, 0, 0);
  g.restore();

  // parapet coping: stone band around the slab
  const TH = 20;
  g.fillStyle = '#a9785a';
  g.fillRect(OUT.x0, OUT.y0, oW, TH);
  g.fillRect(OUT.x0, OUT.y1 - TH, oW, TH);
  g.fillRect(OUT.x0, OUT.y0, TH, oH);
  g.fillRect(OUT.x1 - TH, OUT.y0, TH, oH);
  g.fillStyle = 'rgba(255,225,195,.22)';
  g.fillRect(OUT.x0, OUT.y0, oW, 4);
  g.fillRect(OUT.x0, OUT.y1 - TH, oW, 3);
  g.fillRect(OUT.x0, OUT.y0, 4, oH);
  g.fillStyle = 'rgba(50,20,8,.3)';
  g.fillRect(OUT.x0, OUT.y0 + TH, oW, 7);
  g.fillRect(OUT.x0, OUT.y1 - TH - 6, oW, 6);
  g.fillRect(OUT.x0 + TH, OUT.y0, 7, oH);
  g.fillRect(OUT.x1 - TH - 6, OUT.y0, 6, oH);
  g.strokeStyle = 'rgba(0,0,0,.35)';
  g.lineWidth = 2;
  g.beginPath();
  if (g.roundRect) g.roundRect(OUT.x0, OUT.y0, oW, oH, 10); else g.rect(OUT.x0, OUT.y0, oW, oH);
  g.stroke();

  const t = now();

  // crumbs
  for (const c of G.crumbs) {
    const a = clamp(c.life / 2, 0, 1);
    g.save();
    g.globalAlpha = a;
    g.fillStyle = '#e8c98f';
    for (let i = 0; i < 7; i++) {
      const ang = i * 1.1 + c.x * 0.01, rr = 8 + (i % 3) * 7;
      g.beginPath();
      g.arc(c.x + Math.cos(ang) * rr, c.y + Math.sin(ang) * rr, 1.9, 0, 7);
      g.fill();
    }
    g.restore();
  }

  // static crumb piles
  if (G.piles) {
    for (const pl of G.piles) {
      g.save();
      g.globalAlpha = 0.85;
      g.fillStyle = '#e0bd83';
      for (let i = 0; i < pl.n; i++) {
        const a = pl.seed + i * 1.9, rr = 4 + (i % 4) * 4.5;
        g.beginPath();
        g.arc(pl.x + Math.cos(a) * rr, pl.y + Math.sin(a) * rr, 1.8, 0, 7);
        g.fill();
      }
      g.restore();
    }
  }

  // obstacles behind pigeons
  for (const o of G.obs) drawObstacle(o);

  // pigeons sorted by depth
  const list = [];
  for (const p of G.flock) if (p.alive) list.push({ p, kind: 'ai' });
  if (G.them && G.them.alive) list.push({ p: G.them, kind: 'them' });
  if (G.me && G.me.alive) list.push({ p: G.me, kind: 'me' });
  list.sort((a, b) => a.p.y - b.p.y);

  for (const it of list) {
    const p = it.p;
    if (it.kind === 'them') {
      if (p._dx === undefined) { p._dx = p.x; p._dy = p.y; }
      p._dx = lerp(p._dx, p.x, 0.3);
      p._dy = lerp(p._dy, p.y, 0.3);
      drawPigeon(p, t, { px: p._dx, py: p._dy, sus: p.sus || 0 });
    } else if (it.kind === 'me') {
      drawPigeon(p, t, { mine: true, sus: p.sus, pecking: G.pecking });
    } else {
      let dx = p.x, dy = p.y;
      if (G.role === 'guest') {
        if (p._dx === undefined) { p._dx = p.x; p._dy = p.y; }
        p._dx = lerp(p._dx, p.x, 0.25);
        p._dy = lerp(p._dy, p.y, 0.25);
        dx = p._dx; dy = p._dy;
      }
      drawPigeon(p, t, { px: dx, py: dy, sus: 0 });
    }
  }

  // bullets
  for (const b of G.bullets) {
    g.save();
    g.strokeStyle = 'rgba(255,225,150,.75)';
    g.lineWidth = 3;
    g.beginPath();
    g.moveTo(b.x, b.y);
    g.lineTo(b.x - b.vx * 0.018, b.y - b.vy * 0.018);
    g.stroke();
    g.fillStyle = '#fff6c8';
    g.beginPath(); g.arc(b.x, b.y, 2.6, 0, 7); g.fill();
    g.restore();
  }

  // fx
  for (const f of G.fx) {
    const age = clamp((t - f.t0) / (f.life || 0.5), 0, 1);
    const a = clamp(1 - age, 0, 1);
    g.save();
    g.globalAlpha = a;
    if (f.t === 'feathers') {
      g.fillStyle = '#cfd6dd';
      for (let i = 0; i < (f.n || 8); i++) {
        const ang = i * 2.3 + f.x, rr = 6 + age * 34;
        g.save();
        g.translate(f.x + Math.cos(ang) * rr, f.y + Math.sin(ang) * rr - age * 12);
        g.rotate(ang + age * 4);
        g.beginPath(); g.ellipse(0, 0, 4.5, 1.8, 0, 0, 7); g.fill();
        g.restore();
      }
    } else if (f.t === 'puff') {
      g.fillStyle = 'rgba(220,205,190,.7)';
      g.beginPath(); g.arc(f.x, f.y, 3 + age * 9, 0, 7); g.fill();
    } else if (f.t === 'flash') {
      g.fillStyle = '#ffe08a';
      g.beginPath();
      g.arc(f.x, f.y, Math.max(1, 5 + (1 - age) * 9), 0, 7);
      g.fill();
    } else if (f.t === 'tracer') {
      g.strokeStyle = 'rgba(255,235,170,.85)';
      g.lineWidth = 2;
      g.beginPath(); g.moveTo(f.x, f.y); g.lineTo(f.tx, f.ty); g.stroke();
    } else if (f.t === 'ring') {
      g.strokeStyle = f.color || '#ffd166';
      g.lineWidth = 3;
      g.beginPath(); g.arc(f.x, f.y, f.r, 0, 7); g.stroke();
    } else if (f.t === 'ping') {
      g.strokeStyle = f.color || '#e4572e';
      g.lineWidth = 3;
      g.beginPath(); g.arc(f.x, f.y, f.r, 0, 7); g.stroke();
      g.globalAlpha = a * 0.25;
      g.fillStyle = f.color || '#e4572e';
      g.beginPath(); g.arc(f.x, f.y, f.r, 0, 7); g.fill();
    } else if (f.t === 'crumbs') {
      g.fillStyle = '#e8c98f';
      for (let i = 0; i < 8; i++) {
        const ang = i * 0.9, rr = age * 30;
        g.beginPath(); g.arc(f.x + Math.cos(ang) * rr, f.y + Math.sin(ang) * rr, 2, 0, 7); g.fill();
      }
    }
    g.restore();
  }

  // vignette
  const vg = g.createRadialGradient(W / 2, H / 2, H * 0.35, W / 2, H / 2, H * 0.78);
  vg.addColorStop(0, 'rgba(0,0,0,0)');
  vg.addColorStop(1, 'rgba(20,8,2,.45)');
  g.fillStyle = vg;
  g.fillRect(0, 0, W, H);

  g.restore();
}

/* ---------------- HUD ---------------- */
function updateHUD() {
  if (G.screen !== 'play') return;
  const m = Math.floor(G.timeLeft / 60), s = Math.floor(G.timeLeft % 60);
  const tm = document.getElementById('timer');
  tm.textContent = m + ':' + String(s).padStart(2, '0');
  tm.classList.toggle('low', G.timeLeft < 15);

  const me = G.me;
  if (!me) return;
  updateSusHUD(me);
  updateFlyHUD(me);

  document.getElementById('crumbCount').textContent = me.crumbs;
  const wn = document.getElementById('wepName'), pips = document.querySelectorAll('#wepPips i');
  if (wn) wn.textContent = WEAPONS[me.weapon || 0].name;
  for (let i = 0; i < pips.length; i++) pips[i].classList.toggle('on', i === (me.weapon || 0));

  const dots = document.querySelectorAll('#score .dot');
  if (dots.length >= 4) {
    dots[0].classList.toggle('on', G.myWins > 0);
    dots[1].classList.toggle('on', G.myWins > 1);
    dots[2].classList.toggle('on', G.theirWins > 0);
    dots[3].classList.toggle('on', G.theirWins > 1);
  }
}

/* ---------------- suspicion meter ----------------
   Read at a glance, from across the room: a fill, a word, and the reason the
   number is moving. The same thresholds the other player's screen uses. */
function updateSusHUD(me) {
  const sus = me.sus || 0;
  const fill = document.getElementById('suspFill');
  if (!fill) return;
  fill.style.width = Math.max(0, Math.min(100, sus)).toFixed(1) + '%';
  fill.style.background = sus > 70 ? '#e4572e' : sus > 40 ? '#ffc46b' : '#8ec07c';

  const wrap = document.getElementById('suspWrap');
  const lbl = document.getElementById('suspLabel');
  const pct = document.getElementById('suspPct');
  const why = document.getElementById('suspWhy');

  const lit = (me.tellT || 0) > 0;
  const hot = sus >= 70;
  if (wrap) {
    wrap.classList.toggle('hot', hot && !lit);
    wrap.classList.toggle('lit', lit);
    wrap.classList.toggle('warn', sus >= 40 && sus < 70);
  }
  if (lbl) {
    lbl.textContent = lit ? 'lit up' : hot ? 'they can see you' : sus >= 40 ? 'looking odd' : 'blending in';
  }
  if (pct) pct.textContent = String(Math.round(sus));
  if (why) {
    why.textContent = lit ? 'a shot gives you away for two seconds'
      : me.flying ? 'you are up in the air - the whole roof can see you'
      : me.susWhy ? me.susWhy
      : 'you look like a pigeon';
  }
}

function updateFlyHUD(me) {
  const btn = document.getElementById('flyBtn');
  const cnt = document.getElementById('flyCount');
  if (!btn || !cnt) return;
  const flying = !!me.flying;
  btn.classList.toggle('on', flying);
  btn.classList.toggle('out', !flying && G.flightCharges <= 0);
  if (flying) {
    cnt.textContent = Math.max(0, Math.ceil(me.flyT || 0)) + 's';
  } else {
    cnt.textContent = G.flightCharges > 0 ? String(G.flightCharges) : '0';
  }
  const nm = btn.querySelector('span');
  if (nm) nm.textContent = flying ? 'land' : 'fly';
}
