'use strict';

/* ---------------- dom ---------------- */
const $ = id => document.getElementById(id);
const screens = { menu: $('menu'), join: $('joinScreen'), lobby: $('lobby'), end: $('endScreen'), look: $('look') };
const hud = $('hud');

function showScreen(name) {
  Object.keys(screens).forEach(k => screens[k].classList.toggle('hidden', k !== name));
  hud.classList.toggle('hidden', name !== 'play');
  G.screen = name === 'join' ? 'join' : name;
}

function startPlay() {
  stopLobbyWatch();
  showNewRoom(false);
  Object.keys(screens).forEach(k => screens[k].classList.add('hidden'));
  hud.classList.remove('hidden');
  G.screen = 'play';
  fit();
  setView(G.view);
}

let toastT = null;
function toast(msg) {
  const el = $('toast');
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(toastT);
  toastT = setTimeout(() => el.classList.remove('show'), 1700);
}

function setLobbyHint(t) { $('lobbyHint').textContent = t; }

/* ---------------- codes ---------------- */
const ALPHA = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
function newCode() {
  let s = '';
  for (let i = 0; i < 6; i++) s += ALPHA[(Math.random() * ALPHA.length) | 0];
  return s.slice(0, 3) + '-' + s.slice(3);
}
const cleanCode = c => (c || '').toUpperCase().replace(/[^A-Z0-9]/g, '');

/* ---------------- lobby / connection ---------------- */
let lobbyTimer = null;

/* the lobby must never be a dead screen: it always says what is happening, and
   when the room is not going to happen it offers a fresh code */
let lobbyWatch = null;
function setLobbyStatus(txt, warn) {
  const el = $('lobbyStatus');
  if (!el) return;
  el.textContent = txt || '';
  el.classList.toggle('warn', !!warn);
}
function showNewRoom(on) {
  const b = $('lobbyNew');
  if (b) b.classList.toggle('hidden', !on);
}
function stopLobbyWatch() {
  if (lobbyWatch) { clearInterval(lobbyWatch); lobbyWatch = null; }
}
function startLobbyWatch() {
  stopLobbyWatch();
  const t0 = performance.now();
  let sawPeer = false;
  lobbyWatch = setInterval(() => {
    if (G.screen !== 'lobby') { stopLobbyWatch(); return; }
    if (G.lastPeer && now() - G.lastPeer < 3500) { sawPeer = true; showNewRoom(false); return; }
    const el = performance.now() - t0;
    if (sawPeer) {
      setLobbyHint('the room went quiet');
      setLobbyStatus('they dropped off — ask for a new code', true);
      showNewRoom(true);
      return;
    }
    if (G.role === 'guest') {
      if (el > 22000) {
        setLobbyHint('this room looks closed');
        setLobbyStatus('no answer from the host', true);
        showNewRoom(true);
      } else if (el > 10000) {
        setLobbyStatus('no answer yet — is their page still open?', true);
      }
    } else if (el > 22000) {
      setLobbyStatus('still waiting — check they opened the link', true);
    }
  }, 1000);
}

function connectRoom(code, role, mode) {
  G.mode = mode || 'online';
  G.role = role;
  G.code = cleanCode(code);
  G.myWins = 0; G.theirWins = 0; G.round = 1;
  G.flightCharges = FLY_CHARGES;
  G.myName = G.myName || loadName();
  G.net = new Net();
  G.net.onmsg = handleMsg;
  $('conn').classList.remove('hidden');
  $('conn').textContent = 'connecting…';
  setLobbyStatus('connecting…');
  showNewRoom(false);
  startLobbyWatch();
  G.net.connect(G.code, (status) => {
    if (status === 'ready') {
      $('conn').classList.add('hidden');
      setLobbyStatus(G.role === 'host' ? 'online — waiting for a friend' : 'online — looking for the room…');
      if (G.role === 'host') G.net.send({ k: 'host' });
    } else if (status === 'reconnecting') {
      $('conn').classList.remove('hidden');
      $('conn').textContent = 'reconnecting…';
      setLobbyStatus('reconnecting…', true);
    } else if (status === 'error') {
      $('conn').classList.remove('hidden');
      $('conn').textContent = 'network trouble — retrying…';
      setLobbyStatus('network trouble — retrying…', true);
    }
  });

  clearInterval(lobbyTimer);
  lobbyTimer = setInterval(() => {
    if (G.screen === 'lobby') {
      if (G.role === 'host') G.net.send({ k: 'host' });
      else G.net.send({ k: 'join' });
    }
  }, 1100);
}

/* ---------------- buttons ---------------- */
$('createBtn').onclick = () => {
  Sound.init(); Sound.click();
  const code = newCode();
  $('bigCode').textContent = code;
  setLobbyHint('send this code to a friend');
  showScreen('lobby');
  if (G.myName) toast('you are ' + G.myName);
  connectRoom(code, 'host', 'online');
};


/* ---------------- sharing ----------------
   One tap: the phone's own share sheet where it exists, a copied link where it
   does not. The room link carries the code, so a friend lands on the join screen
   with it already filled in. */
const GAME_URL = 'https://michael92921992.github.io/flock/';
function roomLink(code) {
  const c = cleanCode(code || G.code || '');
  return c.length >= 5 ? GAME_URL + '?join=' + c : GAME_URL;
}
function sharePayload(kind) {
  const code = cleanCode(G.code || '');
  const shown = code.length >= 5 ? code.slice(0, 3) + '-' + code.slice(3) : '';
  if (kind === 'room' && shown) {
    return { title: 'FLOCK',
      text: 'Play FLOCK with me. Room code ' + shown + ' — open this and it drops you straight in:',
      url: roomLink(code) };
  }
  if (kind === 'result' && G.myWins + G.theirWins > 0) {
    const line = G.myWins > G.theirWins ? 'I took it ' + G.myWins + '–' + G.theirWins
               : G.myWins < G.theirWins ? 'I lost ' + G.myWins + '–' + G.theirWins
               : 'we drew ' + G.myWins + '–' + G.theirWins;
    return { title: 'FLOCK',
      text: 'FLOCK: ' + line + ' — two pigeons on a roof, one of them is a person. Your turn' +
            (shown ? ' (room ' + shown + ')' : '') + ':',
      url: roomLink(code) };
  }
  return { title: 'FLOCK',
    text: 'FLOCK — two pigeons on a roof, one of them is a person. Peck, wander, blend in, and shoot whoever looks human. Play with me:',
    url: GAME_URL };
}
function copyText(txt) {
  const done = () => toast('link copied — paste it anywhere');
  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(txt).then(done).catch(() => legacyCopy(txt, done));
  } else legacyCopy(txt, done);
}
function legacyCopy(txt, done) {
  try {
    const ta = document.createElement('textarea');
    ta.value = txt;
    ta.setAttribute('readonly', '');
    ta.style.cssText = 'position:fixed;top:0;left:0;opacity:0;';
    document.body.appendChild(ta);
    ta.select();
    ta.setSelectionRange(0, txt.length);
    const ok = document.execCommand('copy');
    document.body.removeChild(ta);
    if (ok) done(); else toast('copy failed');
  } catch (e) { toast('copy failed'); }
}
function shareNow(kind) {
  Sound.click();
  const payload = sharePayload(kind);
  const plain = payload.text + ' ' + payload.url;
  if (navigator.share) {
    navigator.share(payload).catch(err => {
      if (err && err.name === 'AbortError') return;   // he closed the sheet
      copyText(plain);
    });
    return;
  }
  copyText(plain);
}
if ($('inviteBtn')) $('inviteBtn').onclick = () => { Sound.init(); shareNow('invite'); };
if ($('shareBtn')) $('shareBtn').onclick = () => { Sound.init(); shareNow('room'); };
if ($('endShare')) $('endShare').onclick = () => { Sound.init(); shareNow('result'); };

/* ---------------- pigeon customiser ---------------- */
let lookDraft = null;
function chipRow(el, items, key, isSwatch) {
  el.innerHTML = '';
  items.forEach((it, i) => {
    const b = document.createElement('button');
    b.className = 'chip' + (isSwatch ? ' sw' : ' txt');
    if (isSwatch) { b.style.background = it.body; b.title = it.name; }
    else b.textContent = it;
    if (lookDraft[key] === i) b.classList.add('on');
    b.onclick = () => {
      lookDraft[key] = i;
      Sound.click();
      [...el.children].forEach((c, j) => c.classList.toggle('on', j === i));
      if (window.R3D && R3D.previewLook) R3D.previewLook(lookDraft);
    };
    el.appendChild(b);
  });
}
/* camera sensitivity: 1 = slow and precise, 10 = the old (fast) rate */
const SENS_DEFAULT = 3, SENS_YAW0 = 0.0012, SENS_YAW_STEP = 0.0012, SENS_PITCH = 0.72;
function sensLevel() {
  const v = (G.myLook && typeof G.myLook.s === 'number') ? G.myLook.s : SENS_DEFAULT;
  return Math.max(1, Math.min(10, Math.round(v)));
}
function setSensUI(v) {
  const lvl = Math.max(1, Math.min(10, Math.round(v || SENS_DEFAULT)));
  if ($('lookSens')) $('lookSens').value = String(lvl);
  if ($('lookSensVal')) $('lookSensVal').textContent = String(lvl);
}
if ($('lookSens')) $('lookSens').oninput = () => {
  const lvl = Math.max(1, Math.min(10, Math.round(+$('lookSens').value || SENS_DEFAULT)));
  if (!lookDraft) lookDraft = Object.assign({}, G.myLook || loadLook());
  lookDraft.s = lvl;
  setSensUI(lvl);
  G.myLook = Object.assign({}, lookDraft);
  saveLook(G.myLook);
};

function openLook() {
  lookDraft = Object.assign({}, G.myLook || loadLook());
  if (!lookDraft.s) lookDraft.s = SENS_DEFAULT;
  setSensUI(lookDraft.s);
  $('lookName').value = G.myName || '';
  chipRow($('lookBody'), PALETTE, 'p', true);
  chipRow($('lookHat'), HATS, 'h', false);
  chipRow($('lookNeck'), NECKS, 'n', false);
  chipRow($('lookWear'), WEARS, 'w', false);
  showScreen('look');
  if (window.R3D && R3D.previewLook) R3D.previewLook(lookDraft);
}
$('lookBtn').onclick = () => { Sound.init(); Sound.click(); openLook(); };
$('lookDone').onclick = () => {
  Sound.click();
  saveLook(lookDraft);
  const nm = ($('lookName').value || '').trim().slice(0, 14);
  G.myName = nm;
  try { localStorage.setItem('flock_name', nm); } catch (e) {}
  if (window.R3D && R3D.previewOff) R3D.previewOff();
  showScreen('menu');
};

$('joinBtn').onclick = () => {
  Sound.init(); Sound.click();
  showScreen('join');
  setTimeout(() => $('codeInput').focus(), 200);
};

$('joinBack').onclick = () => { Sound.click(); showScreen('menu'); };

$('joinGo').onclick = () => {
  const c = cleanCode($('codeInput').value);
  if (c.length < 5) { $('codeInput').focus(); return; }
  Sound.click();
  $('bigCode').textContent = c.slice(0, 3) + '-' + c.slice(3);
  setLobbyHint('looking for the room…');
  showScreen('lobby');
  connectRoom(c, 'guest', 'online');
};

$('lobbyBack').onclick = () => {
  Sound.click();
  clearInterval(lobbyTimer);
  stopLobbyWatch();
  G.net && G.net.close();
  G.net = null;
  showScreen('menu');
};

$('lobbyNew').onclick = () => {
  Sound.click();
  clearInterval(lobbyTimer);
  stopLobbyWatch();
  G.net && G.net.close();
  const code = newCode();
  $('bigCode').textContent = code;
  setLobbyHint('send this code to a friend');
  showNewRoom(false);
  showScreen('lobby');
  connectRoom(code, 'host', 'online');
};

$('practiceBtn').onclick = () => {
  Sound.init(); Sound.click();
  G.mode = 'practice'; G.role = 'host';
  G.myName = G.myName || loadName();
  G.myWins = 0; G.theirWins = 0; G.round = 1;
  G.flightCharges = FLY_CHARGES;
  startPlay();
  newRound((Math.random() * 1e6) | 0, null);
  toast(G.myName ? ('you are ' + G.myName + '. blend in.') : 'find the agent. it is one of them.');
};

$('replayBtn').onclick = () => {
  Sound.click();
  openReplay();
};
$('rpClose').onclick = () => { Sound.click(); closeReplay(); };
$('rpAgain').onclick = (e) => { e.stopPropagation(); Sound.click(); replayAgain(); };
$('rpCv').addEventListener('pointerdown', (e) => {
  e.preventDefault();
  if (RP.empty) return;
  RP.pause = !RP.pause;
  if (!RP.pause && !RP.raf) RP.raf = requestAnimationFrame(rpLoop);
});

$('endBack').onclick = () => {
  Sound.click();
  clearInterval(lobbyTimer);
  G.net && G.net.close();
  G.net = null;
  G.running = false;
  showScreen('menu');
};

$('nextBtn').onclick = () => {
  Sound.click();
  if (G.mode === 'practice') {
    startPlay();
    newRound((Math.random() * 1e6) | 0, null);
    return;
  }
  if (G.myWins >= 2 || G.theirWins >= 2) {
    G.myWins = 0; G.theirWins = 0; G.round = 1;
    G.flightCharges = FLY_CHARGES;
  } else {
    G.round++;
  }
  startPlay();
  if (G.role === 'host') beginOnlineRound(true);
  else {
    G.net && G.net.send({ k: 'rematch' });
    toast('waiting for the next round…');
  }
};

$('viewBtn').addEventListener('pointerdown', (e) => {
  e.preventDefault();
  if (!G.me || !G.running) return;
  Sound.click();
  setView(G.view === 'first' ? 'third' : 'first');
});

$('muteBtn').onclick = () => {
  Sound.muted = !Sound.muted;
  localStorage.setItem('flock_muted', Sound.muted ? '1' : '0');
  $('muteBtn').textContent = Sound.muted ? '✕' : '♪';
  if (!Sound.muted) Sound.init();
  toast(Sound.muted ? 'sound off' : 'sound on');
};
/* the phone suspends audio when the page is backgrounded, on a call, or on screen
   lock: wake it again on any touch and whenever we come back to the foreground */
['pointerdown', 'touchstart', 'keydown'].forEach(ev =>
  window.addEventListener(ev, () => { Sound.init(); }, { passive: true, capture: true }));
document.addEventListener('visibilitychange', () => { if (!document.hidden) Sound.init(); });
window.addEventListener('focus', () => Sound.init());
window.addEventListener('pageshow', () => Sound.init());
$('muteBtn').textContent = Sound.muted ? '✕' : '♪';

/* ---------------- end screen ---------------- */
function showEndScreen(winner, reason) {
  closeReplay();
  const matchOver = G.myWins >= 2 || G.theirWins >= 2;
  let title = '', sub = '';
  if (winner === 'me') {
    title = matchOver ? 'you win' : 'got them';
    sub = reason === 'kill' ? 'clean shot. nobody else on that roof noticed.' : 'nobody fired. you were the better pigeon.';
  } else if (winner === 'them') {
    title = matchOver ? 'they win' : 'got you';
    sub = reason === 'kill' ? 'they picked you out of the flock.' : 'you twitched more than they did.';
  } else {
    title = 'nobody';
    sub = 'two very convincing pigeons.';
  }
  if (matchOver) title = G.myWins >= 2 ? 'you win the match' : 'they win the match';
  $('endTitle').textContent = title;
  $('endSub').textContent = sub;
  $('endScore').textContent = (G.myName || 'you') + ' ' + G.myWins + '  —  ' + G.theirWins + ' them';
  $('nextBtn').textContent = matchOver ? 'play again' : 'next round';
  setTimeout(() => showScreen('end'), 900);
}

/* ---------------- input ---------------- */
/* Every finger is tracked by pointerId, so the movement arrows and the camera
   drag are genuinely independent: a thumb held on an arrow keeps the pigeon
   walking while another finger turns the camera. */
const pointers = new Map();
function lookPointer() {
  for (const p of pointers.values()) if (p.role === 'look') return p;
  return null;
}

function onDown(e) {
  e.preventDefault();
  Sound.init();
  if (G.screen !== 'play') return;
  if (G.view === 'first' && G.me) {
    // one finger steers the camera; extra fingers on the roof are ignored
    if (lookPointer()) return;
    pointers.set(e.pointerId, { role: 'look', x: e.clientX, y: e.clientY,
                                lx: e.clientX, ly: e.clientY, t: performance.now(), moved: 0 });
    try { e.currentTarget.setPointerCapture(e.pointerId); } catch (err) {}
    return;
  }
  if (pointers.size) return;                      // third person: one steering finger is enough
  const w = toWorld(e.clientX, e.clientY);
  if (!w) return;
  pointers.set(e.pointerId, { role: 'tp', x: e.clientX, y: e.clientY, t: performance.now(), moved: 0 });
  G.input.tx = w.x; G.input.ty = w.y;
  G.input.active = true;
  G.lastTap = w;
  G.lastTapAt = performance.now();
  try { e.currentTarget.setPointerCapture(e.pointerId); } catch (err) {}
}

function onMove(e) {
  const p = pointers.get(e.pointerId);
  if (!p) return;
  const mag = Math.hypot(e.clientX - p.x, e.clientY - p.y);
  p.moved = Math.max(p.moved, mag);
  if (p.role === 'look') {
    // per-event delta, not the distance from where the finger went down:
    // a finger fires dozens of move events, so a cumulative delta multiplied
    // the turn rate by the event count (that was the "way too fast")
    const mx = e.clientX - p.lx, my = e.clientY - p.ly;
    p.lx = e.clientX; p.ly = e.clientY;
    const lvl = sensLevel(), yr = SENS_YAW0 + lvl * SENS_YAW_STEP;
    if (window.R3D && R3D.look) R3D.look(mx * yr, my * yr * SENS_PITCH);
    return;
  }
  const w = toWorld(e.clientX, e.clientY);
  if (!w) return;
  G.input.tx = w.x; G.input.ty = w.y;
  G.lastTap = w;
}

function onUp(e) {
  const p = pointers.get(e.pointerId);
  if (!p) return;
  pointers.delete(e.pointerId);
  const quick = performance.now() - p.t < 320 && p.moved < 14;
  if (p.role === 'look') {
    // lifting the camera finger must never stop a held arrow
    if (quick && G.screen === 'play' && G.me && G.me.gun) {
      const a = (window.R3D && typeof R3D.yaw === 'number') ? R3D.yaw : G.me.dir;
      shootAt(G.me.x + Math.cos(a) * 420, G.me.y + Math.sin(a) * 420);
    }
    return;
  }
  G.input.active = held.size > 0;
  if (G.screen === 'play' && quick && G.me && G.me.gun) {
    const w = toWorld(e.clientX, e.clientY);
    if (w) shootAt(w.x, w.y);
  }
}

/* first person: the shot follows the crosshair, not the finger */
function crosshairWorld() {
  const cv3 = document.getElementById('cv3d');
  if (!cv3 || !window.R3D || !R3D.toWorld || !R3D.ready) return null;
  const r = cv3.getBoundingClientRect();
  return R3D.toWorld(r.left + r.width / 2, r.top + r.height / 2);
}

function hitMark() {
  const h = $('hitmark');
  if (!h) return;
  const hh = Math.max(240, window.innerHeight - 88 - 176);
  h.style.top = (88 + hh / 2) + 'px';
  h.classList.remove('show');
  void h.offsetWidth;
  h.classList.add('show');
}

function placeXhair() {
  const x = $('xhair');
  if (!x) return;
  const h = Math.max(240, window.innerHeight - 88 - 176);
  x.style.top = (88 + h / 2) + 'px';
}

function setView(v) {
  if (v === 'first' && !(window.R3D && R3D.ready)) { toast('first person needs the 3D view'); return; }
  G.view = v === 'first' ? 'first' : 'third';
  const b = $('viewBtn');
  if (b) { b.textContent = G.view === 'first' ? '1st' : '3rd'; b.classList.toggle('on', G.view === 'first'); }
  const x = $('xhair');
  if (x) x.classList.toggle('on', G.view === 'first');
  placeXhair();
  if (G.me && G.running) toast(G.view === 'first' ? 'first person' : 'third person');
}
window.addEventListener('resize', placeXhair);

function onCancel(e) {
  if (e && e.pointerId !== undefined) pointers.delete(e.pointerId);
  if (!pointers.size && !held.size) G.input.active = false;
}

const PLAY_SURFACES = [document.getElementById('cv'), document.getElementById('cv3d')].filter(Boolean);
PLAY_SURFACES.forEach(el => {
  el.addEventListener('pointerdown', onDown);
  el.addEventListener('pointermove', onMove);
  el.addEventListener('pointerup', onUp);
  el.addEventListener('pointercancel', onCancel);
});

const peckBtn = $('peckBtn');
function peckOn(e) {
  e.preventDefault();
  if (G.me && G.me.flying) { toast('land first'); return; }
  G.pecking = true; peckBtn.classList.add('on');
  if (G.me && Math.random() < 0.35) Sound.peck();
}
function peckOff(e) { e.preventDefault(); G.pecking = false; peckBtn.classList.remove('on'); }
peckBtn.addEventListener('pointerdown', peckOn);
peckBtn.addEventListener('pointerup', peckOff);
peckBtn.addEventListener('pointerleave', peckOff);
peckBtn.addEventListener('pointercancel', peckOff);

$('cooBtn').addEventListener('pointerdown', (e) => {
  e.preventDefault();
  Sound.coo();
  if (G.mode !== 'practice' && G.net) G.net.send({ k: 'ev', e: 'spook' });
});

/* the gun button is a trigger: it fires the instant it is pressed, keeps firing
   while held, and the gun lowers itself three seconds after the last shot so the
   sunglasses tell still costs something */
let gunFireTimer = null, gunLowerTimer = null, gunPointer = null;

function aimTarget() {
  if (G.view === 'first' && window.R3D && typeof R3D.yaw === 'number') {
    const a = R3D.yaw;
    return { x: G.me.x + Math.cos(a) * 420, y: G.me.y + Math.sin(a) * 420 };
  }
  if (G.input.active) return { x: G.input.tx, y: G.input.ty };
  if (G.lastTap && performance.now() - (G.lastTapAt || 0) < 8000) return { x: G.lastTap.x, y: G.lastTap.y };
  return { x: G.me.x + Math.cos(G.me.dir) * 420, y: G.me.y + Math.sin(G.me.dir) * 420 };
}

function scheduleGunLower() {
  if (gunLowerTimer) clearTimeout(gunLowerTimer);
  gunLowerTimer = setTimeout(() => {
    gunLowerTimer = null;
    if (gunFireTimer || !G.me || !G.me.gun) return;
    G.me.gun = false;
    $('gunBtn').classList.remove('on');
    updateHUD();
  }, 3000);
}

/* fire at a point: raises the gun if it is down, then shoots */
function fireNow(tx, ty) {
  if (!G.me || !G.running || !G.me.alive) return;
  if (!G.me.gun) {
    G.me.gun = true;
    $('gunBtn').classList.add('on');
    toast('gun up. sunglasses on. you are visible.');
    updateHUD();
  }
  shootAt(tx, ty);
  scheduleGunLower();
}

function gunFire() {
  if (!G.me || !G.running || !G.me.alive) return;
  const t = aimTarget();
  fireNow(t.x, t.y);
}

$('gunBtn').addEventListener('pointerdown', (e) => {
  e.preventDefault();
  if (!G.me || !G.running) return;
  Sound.init();
  Sound.click();
  gunPointer = e.pointerId;
  try { e.currentTarget.setPointerCapture(e.pointerId); } catch (err) {}
  gunFire();
  if (!gunFireTimer) gunFireTimer = setInterval(gunFire, 80);
});
function stopGun(e) {
  if (e && gunPointer !== null && e.pointerId !== gunPointer) return;
  gunPointer = null;
  if (gunFireTimer) { clearInterval(gunFireTimer); gunFireTimer = null; }
  scheduleGunLower();
}
$('gunBtn').addEventListener('pointerup', stopGun);
$('gunBtn').addEventListener('pointercancel', stopGun);
$('gunBtn').addEventListener('lostpointercapture', stopGun);

/* ---------------- movement pad ---------------- */
const DIRS = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] };
const held = new Set();
function applyPad() {
  if (!G.me || !G.running) { G.input.padDir = null; return; }
  let ax = 0, ay = 0;
  for (const d of held) { ax += DIRS[d][0]; ay += DIRS[d][1]; }
  if (!ax && !ay) { G.input.padDir = null; G.input.active = false; return; }
  const len = Math.hypot(ax, ay) || 1;
  ax /= len; ay /= len;
  let wx, wy;
  if (G.view === 'first' && window.R3D && typeof R3D.yaw === 'number') {
    const a = R3D.yaw;
    const fx = Math.cos(a), fy = Math.sin(a), rx = -Math.sin(a), ry = Math.cos(a);
    wx = fx * (-ay) + rx * ax;
    wy = fy * (-ay) + ry * ax;
  } else {
    wx = ax; wy = ay;
  }
  const wl = Math.hypot(wx, wy) || 1;
  G.input.padDir = { x: wx / wl, y: wy / wl, reach: 150 };
  G.input.active = true;
}
document.querySelectorAll('.dbtn').forEach(b => {
  const dir = b.dataset.dir;
  let pid = null;
  const on = (e) => {
    e.preventDefault();
    if (pid !== null) return;                     // this button already owns a finger
    pid = e.pointerId;
    try { b.setPointerCapture(e.pointerId); } catch (err) {}
    held.add(dir); b.classList.add('on'); applyPad();
  };
  const off = (e) => {
    if (pid !== null && e && e.pointerId !== pid) return;
    if (e) e.preventDefault();
    pid = null; held.delete(dir); b.classList.remove('on'); applyPad();
  };
  b.addEventListener('pointerdown', on);
  b.addEventListener('pointerup', off);
  b.addEventListener('pointercancel', off);
  b.addEventListener('lostpointercapture', off);
});

$('flyBtn').addEventListener('pointerdown', (e) => {
  e.preventDefault();
  if (!G.me || !G.running) return;
  Sound.init();
  toggleFlight();
});

$('wepBtn').addEventListener('pointerdown', (e) => {
  e.preventDefault();
  if (!G.me || !G.running) return;
  setWeapon(((G.me.weapon || 0) + 1) % WEAPONS.length);
});

$('crumbBtn').addEventListener('pointerdown', (e) => {
  e.preventDefault();
  if (!G.me || !G.running) return;
  if (G.me.crumbs <= 0) { toast('no crumbs left'); return; }
  let tx, ty;
  if (G.lastTap && performance.now() - (G.lastTapAt || 0) < 4000) { tx = G.lastTap.x; ty = G.lastTap.y; }
  else { tx = G.me.x + Math.cos(G.me.dir) * 140; ty = G.me.y + Math.sin(G.me.dir) * 140; }
  tx = clamp(tx, PLAY.x0 + 20, PLAY.x1 - 20);
  ty = clamp(ty, PLAY.y0 + 20, PLAY.y1 - 20);
  throwCrumbs(tx, ty);
});

// keep lastTapAt fresh
cv.addEventListener('pointerdown', () => { G.lastTapAt = performance.now(); }, true);

window.addEventListener('keydown', (e) => {
  if (G.screen !== 'play' || !G.me) return;
  if (e.key === ' ') { G.pecking = true; peckBtn.classList.add('on'); }
  if (e.key === 'g') { G.me.gun = !G.me.gun; $('gunBtn').classList.toggle('on', G.me.gun); }
  if (e.key === 'f' || e.key === 'F') toggleFlight();
  if (e.key === '1' || e.key === '2' || e.key === '3') setWeapon(+e.key - 1);
  if (e.key === 'v' || e.key === 'V') setView(G.view === 'first' ? 'third' : 'first');
});

window.addEventListener('keyup', (e) => {
  if (e.key === ' ') { G.pecking = false; peckBtn.classList.remove('on'); }
});

/* ---------------- watchdog ---------------- */
setInterval(() => {
  if (G.screen === 'play' && G.mode !== 'practice' && G.net && G.lastPeer) {
    const gap = now() - G.lastPeer;
    const el = $('conn');
    if (gap > 6) { el.classList.remove('hidden'); el.textContent = 'lost connection…'; }
    else el.classList.add('hidden');
  }
}, 1500);

/* ---------------- boot ---------------- */
fit();
buildRoof();
if (window.R3D && !R3D.ready) {
  try { R3D.init(); } catch (e) { console.warn('3D unavailable', e); }
}
requestAnimationFrame(frame);
showScreen('menu');

/* someone arrived from a shared room link: put them on the join screen with the
   code filled in, so joining is one tap */
try {
  const invited = cleanCode(new URLSearchParams(location.search).get('join') || '');
  if (invited.length >= 5) {
    $('codeInput').value = invited.slice(0, 3) + '-' + invited.slice(3);
    showScreen('join');
    toast('room ' + invited.slice(0, 3) + '-' + invited.slice(3) + ' — tap join');
  }
} catch (e) {}
