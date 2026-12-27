import * as THREE from 'three';

/* ============================================================
   FLOCK 3D — presentation layer only.
   Reads the same G state the 2D game already produces.
   ============================================================ */

const R3D = { ready: false, cv: null, renderer: null, scene: null, camera: null };
window.R3D = R3D;

let roofGroup = null, flockMeshes = [], myMesh = null, theirMesh = null;
let worldRef = null, flockRef = null;
const camTarget = new THREE.Vector3();
const _tmp = new THREE.Vector3();
const _want = new THREE.Vector3();
const camPos = new THREE.Vector3();
let camInit = false;
let camYaw = null;
let camPitch = -0.34;
let aimGroup = null;

const COL = {
  roof: 0xb06544, roofDark: 0x8e4d35, coping: 0xa9785a, parapet: 0x7d412c,
  brick: 0x8d5a44, metal: 0x9aa3ab, dark: 0x4a4a4a, glass: 0x5f7d88
};

/* ---------- textures ---------- */
function tileTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const g = c.getContext('2d');
  g.fillStyle = '#a85c3e';
  g.fillRect(0, 0, 256, 256);
  const tw = 64, th = 32;
  for (let row = 0; row < 8; row++) {
    const off = (row % 2) * (tw / 2);
    for (let x = -tw; x < 256 + tw; x += tw) {
      const v = Math.random();
      g.fillStyle = v > 0.5 ? `rgba(255,225,200,${0.04 + v * 0.06})` : `rgba(60,25,10,${0.04 + v * 0.07})`;
      g.fillRect(x + off + 1, row * th + 1, tw - 2, th - 2);
      g.strokeStyle = 'rgba(70,30,15,.28)';
      g.lineWidth = 1;
      g.strokeRect(x + off, row * th, tw, th);
    }
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(13, 22);
  t.anisotropy = 2;
  return t;
}

function blobShadowTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d');
  const rg = g.createRadialGradient(32, 32, 2, 32, 32, 30);
  rg.addColorStop(0, 'rgba(20,10,5,.55)');
  rg.addColorStop(1, 'rgba(20,10,5,0)');
  g.fillStyle = rg;
  g.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
}

/* Rayleigh scattering, baked: the sky is a physical gradient - deep blue at the
   zenith, washed out toward the horizon, with forward-scattered warmth around
   the sun - rather than a flat two-stop ramp. */
function skyTexture() {
  const W = 512, H = 256;
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const g = c.getContext('2d');
  const gr = g.createLinearGradient(0, 0, 0, H);
  gr.addColorStop(0.00, '#0d1730');   // zenith, thin air
  gr.addColorStop(0.22, '#1b2b4d');
  gr.addColorStop(0.40, '#3d4a6b');
  gr.addColorStop(0.48, '#7d6a6e');
  gr.addColorStop(0.50, '#b98a6a');   // horizon haze
  gr.addColorStop(0.56, '#8a6248');
  gr.addColorStop(1.00, '#241a1c');
  g.fillStyle = gr;
  g.fillRect(0, 0, W, H);
  // forward scattering around the sun: a wide warm bloom plus a hot core
  const sunX = W * 0.24, sunY = H * 0.44;
  const bloom = g.createRadialGradient(sunX, sunY, 4, sunX, sunY, W * 0.30);
  bloom.addColorStop(0, 'rgba(255,226,178,0.95)');
  bloom.addColorStop(0.18, 'rgba(255,196,132,0.55)');
  bloom.addColorStop(0.5, 'rgba(233,150,104,0.22)');
  bloom.addColorStop(1, 'rgba(200,120,90,0)');
  g.fillStyle = bloom;
  g.fillRect(0, 0, W, H);
  const core = g.createRadialGradient(sunX, sunY, 0, sunX, sunY, 26);
  core.addColorStop(0, 'rgba(255,252,238,1)');
  core.addColorStop(0.4, 'rgba(255,236,196,0.75)');
  core.addColorStop(1, 'rgba(255,210,150,0)');
  g.fillStyle = core;
  g.fillRect(0, 0, W, H);
  const t = new THREE.CanvasTexture(c);
  t.mapping = THREE.EquirectangularReflectionMapping;
  return t;
}

/* volumetric light: soft additive shafts in the air behind the far parapet,
   warmest at dusk. Cheap: seven quads, no post-processing. */
function shaftTexture() {
  const c = document.createElement('canvas');
  c.width = 128; c.height = 64;
  const g = c.getContext('2d');
  const lg = g.createLinearGradient(0, 0, 0, 64);
  lg.addColorStop(0, 'rgba(255,255,255,0)');
  lg.addColorStop(0.45, 'rgba(255,255,255,0.75)');
  lg.addColorStop(0.55, 'rgba(255,255,255,0.75)');
  lg.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = lg;
  g.fillRect(0, 0, 128, 64);
  const hg = g.createLinearGradient(0, 0, 128, 0);
  hg.addColorStop(0, 'rgba(0,0,0,1)');
  hg.addColorStop(0.25, 'rgba(0,0,0,0)');
  hg.addColorStop(0.75, 'rgba(0,0,0,0)');
  hg.addColorStop(1, 'rgba(0,0,0,1)');
  g.globalCompositeOperation = 'destination-out';
  g.fillStyle = hg;
  g.fillRect(0, 0, 128, 64);
  const t = new THREE.CanvasTexture(c);
  return t;
}

function sunGlowTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d');
  const rg = g.createRadialGradient(64, 64, 1, 64, 64, 64);
  rg.addColorStop(0, 'rgba(255,240,214,1)');
  rg.addColorStop(0.25, 'rgba(255,205,150,0.5)');
  rg.addColorStop(1, 'rgba(255,170,110,0)');
  g.fillStyle = rg;
  g.fillRect(0, 0, 128, 128);
  return new THREE.CanvasTexture(c);
}

function signTexture() {
  const c = document.createElement('canvas');
  c.width = 512; c.height = 160;
  const g = c.getContext('2d');
  g.clearRect(0, 0, 512, 160);
  g.font = '900 104px -apple-system, "Segoe UI", Arial, sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.shadowColor = 'rgba(255,150,60,0.95)';
  g.shadowBlur = 26;
  g.fillStyle = '#ffd08a';
  g.fillText('FLOCK', 256, 76);
  g.shadowBlur = 0;
  g.fillStyle = 'rgba(255,232,190,0.95)';
  g.fillText('FLOCK', 256, 76);
  g.fillStyle = 'rgba(255,150,70,0.85)';
  g.fillRect(96, 132, 320, 5);
  return new THREE.CanvasTexture(c);
}

/* ---------- layout: fit the roof into the window between HUD and buttons ---------- */
const HUD_TOP = 88;
const HUD_BOTTOM = 176;
const CAM_PITCH = 53 * Math.PI / 180;
const VIEW_W = 560;
const FRAME_Z_MAX = 1040;
R3D.view = { frameZ: 800, frameX: 400, dist: 560, height: 450, zoff: 340 };

function footprintFor(H, aspect, cam) {
  cam.position.set(0, H, H / Math.tan(CAM_PITCH));
  cam.lookAt(0, 0, 0);
  cam.updateMatrixWorld(true);
  const rc = new THREE.Raycaster();
  const gp = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  const hit = new THREE.Vector3();
  let far = 0, near = 0, hx = 0;
  const xs = [-1, -0.5, 0, 0.5, 1], ys = [-1, -0.5, 0, 0.5, 1];
  for (const nx of xs) for (const ny of ys) {
    rc.setFromCamera({ x: nx, y: ny }, cam);
    if (rc.ray.intersectPlane(gp, hit)) {
      far = Math.max(far, -hit.z);
      near = Math.max(near, hit.z);
      hx = Math.max(hx, Math.abs(hit.x));
    }
  }
  return { far: far, near: near, hx: hx, len: far + near, width: hx * 2 };
}

function layout() {
  const cv = R3D.cv;
  if (!cv || !R3D.renderer) return;
  const w = window.innerWidth;
  const h = Math.max(240, window.innerHeight - HUD_TOP - HUD_BOTTOM);
  cv.style.position = 'absolute';
  cv.style.top = HUD_TOP + 'px';
  cv.style.left = '0';
  cv.style.width = w + 'px';
  cv.style.height = h + 'px';
  cv.style.margin = '0';

  const aspect = w / h;
  R3D.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
  R3D.renderer.setSize(w, h, false);
  const cam = R3D.camera;
  cam.aspect = aspect;
  cam.updateProjectionMatrix();

  const roofW = (PLAY.x1 - PLAY.x0) - 24;
  const roofL = (PLAY.y1 - PLAY.y0) - 24;
  function solveH(pick, target) {
    let lo = 150, hi = 3000, best = 900;
    for (let i = 0; i < 20; i++) {
      const mid = (lo + hi) / 2;
      const fp = footprintFor(mid, aspect, cam);
      if (pick(fp) > target) hi = mid; else lo = mid;
      best = mid;
    }
    return best;
  }
  const Hw = solveH(function (f) { return f.width; }, roofW);
  const Hl = solveH(function (f) { return f.len; }, roofL);
  const H = Math.min(Hw, Hl);
  const fp = footprintFor(H, aspect, cam);
  R3D.view = { height: H, zoff: H / Math.tan(CAM_PITCH), foot: fp, frameZ: fp.len, frameX: fp.width };
}

/* ---------- atmosphere: sun glow + volumetric shafts ---------- */
function buildAtmosphere(scene) {
  const sky = R3D.sky = { shafts: [], glowMat: null, shaftMat: null, signMat: null, lampMat: null };

  const glowMat = new THREE.SpriteMaterial({ map: sunGlowTexture(), color: 0xffe0b0, transparent: true,
    opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false, fog: false });
  const sunGlow = new THREE.Sprite(glowMat);
  sunGlow.scale.set(1250, 1250, 1);
  sunGlow.position.set(-560, 470, -1560);
  scene.add(sunGlow);
  sky.glowMat = glowMat;

  const shaftMat = new THREE.MeshBasicMaterial({ map: shaftTexture(), color: 0xffd9a8, transparent: true,
    opacity: 0.12, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false });
  const shafts = new THREE.Group();
  shafts.position.set(-40, 150, -860);
  const spec = [[-820, 60, -0.42, 1.0], [-430, 180, -0.34, 0.85], [-60, 300, -0.28, 1.0],
                [300, 420, -0.24, 0.7], [640, 210, -0.36, 0.55]];
  for (const [x, y, rz, sc] of spec) {
    const q = new THREE.Mesh(new THREE.PlaneGeometry(2100 * sc, 120 * sc), shaftMat);
    q.position.set(x, y, 0);
    q.rotation.z = rz;
    shafts.add(q);
    sky.shafts.push(q);
  }
  scene.add(shafts);
  sky.shaftMat = shaftMat;
  return sky;
}

/* ---------- build ---------- */
function init() {
  const cv = document.getElementById('cv3d');
  if (!cv) return false;
  R3D.cv = cv;

  const renderer = new THREE.WebGLRenderer({ canvas: cv, antialias: true, alpha: false, powerPreference: 'high-performance' });
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.08;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  R3D.renderer = renderer;

  const scene = new THREE.Scene();
  const skyTex = skyTexture();
  scene.background = skyTex;
  // image-based lighting from that sky: this is what gives the PBR materials
  // something to reflect, and it is what stops flat colours looking like plastic
  try {
    const pmrem = new THREE.PMREMGenerator(renderer);
    pmrem.compileEquirectangularShader();
    const envRT = pmrem.fromEquirectangular(skyTex);
    scene.environment = envRT.texture;
    scene.environmentIntensity = 0.45;
    pmrem.dispose();
  } catch (e) { console.warn('environment map unavailable', e); }
  scene.fog = new THREE.Fog(0x3b3040, 2000, 3800);
  R3D.scene = scene;

  const camera = new THREE.PerspectiveCamera(60, 1, 5, 3000);
  camera.position.set(0, 600, 400);
  R3D.camera = camera;

  const hemi = new THREE.HemisphereLight(0xbcd0ff, 0x5a3a2a, 1.05);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xfff2da, 2.25);
  sun.position.set(-300, 460, -220);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  sun.shadow.camera.left = -560;
  sun.shadow.camera.right = 560;
  sun.shadow.camera.top = 800;
  sun.shadow.camera.bottom = -800;
  sun.shadow.camera.near = 60;
  sun.shadow.camera.far = 1700;
  sun.shadow.bias = -0.0009;
  sun.shadow.normalBias = 2;
  scene.add(sun);
  R3D.sun = sun;
  R3D.hemi = hemi;
  const rim = new THREE.DirectionalLight(0xffd9b0, 0.45);
  rim.position.set(340, 180, 420);
  scene.add(rim);
  const fill = new THREE.DirectionalLight(0x8899cc, 0.35);
  fill.position.set(300, 200, 300);
  scene.add(fill);

  buildAtmosphere(scene);

  const below = new THREE.Mesh(new THREE.PlaneGeometry(2600, 2600), new THREE.MeshBasicMaterial({ color: 0x191420 }));
  below.rotation.x = -Math.PI / 2;
  below.position.y = -260;
  scene.add(below);

  R3D.shadowTex = blobShadowTexture();
  const aimMat = new THREE.MeshBasicMaterial({ color: 0xffc46b, transparent: true, opacity: 0.92, side: THREE.DoubleSide, depthWrite: false });
  const aimRing = new THREE.Mesh(new THREE.RingGeometry(9, 12.5, 26), aimMat);
  aimRing.rotation.x = -Math.PI / 2;
  const aimDot = new THREE.Mesh(new THREE.CircleGeometry(2.4, 14), aimMat);
  aimDot.rotation.x = -Math.PI / 2;
  aimGroup = new THREE.Group();
  aimGroup.add(aimRing);
  aimGroup.add(aimDot);
  aimGroup.visible = false;
  scene.add(aimGroup);

  R3D.ready = true;
  buildFx3();
  layout();
  document.body.classList.add('mode3d');
  cv.classList.remove('hidden3d');
  return true;
}

function clearGroup(g) {
  if (!g) return;
  g.traverse(o => {
    if (o.geometry && o.userData.ownGeo) o.geometry.dispose();
  });
  R3D.scene.remove(g);
}


/* ---------- feather groom, faked ----------
   A real groom is strands of geometry. What actually reads as feathers on a
   phone screen is surface detail: a feather-scale height field turned into a
   normal map plus a roughness map, shared by every bird. Generated once. */
let FEATHER = null;
function featherMaps() {
  if (FEATHER) return FEATHER;
  const N = 128;
  const hc = document.createElement('canvas');
  hc.width = hc.height = N;
  const hg = hc.getContext('2d');
  hg.fillStyle = '#808080';
  hg.fillRect(0, 0, N, N);
  // rows of overlapping scallops, offset like real body feathers
  for (let row = 0; row < 9; row++) {
    const y = row * 15 - 4;
    for (let col = -1; col < 10; col++) {
      const x = col * 15 + (row % 2 ? 7.5 : 0);
      const rw = 9, rh = 13;
      const grd = hg.createLinearGradient(x, y - rh * 0.5, x, y + rh * 0.5);
      grd.addColorStop(0, '#d8d8d8');
      grd.addColorStop(0.55, '#9a9a9a');
      grd.addColorStop(1, '#5e5e5e');
      hg.fillStyle = grd;
      hg.beginPath();
      hg.ellipse(x, y, rw, rh * 0.62, 0, 0, Math.PI * 2);
      hg.fill();
      // the quill line down the middle of each feather
      hg.strokeStyle = 'rgba(255,255,255,0.5)';
      hg.lineWidth = 1.2;
      hg.beginPath();
      hg.moveTo(x, y - rh * 0.45);
      hg.lineTo(x, y + rh * 0.35);
      hg.stroke();
    }
  }
  const src = hg.getImageData(0, 0, N, N).data;
  const height = new Float32Array(N * N);
  for (let i = 0; i < N * N; i++) height[i] = src[i * 4] / 255;

  // normal map from the height field
  const nc = document.createElement('canvas');
  nc.width = nc.height = N;
  const ng = nc.getContext('2d');
  const nimg = ng.createImageData(N, N);
  const strength = 2.6;
  for (let y = 0; y < N; y++) {
    for (let x = 0; x < N; x++) {
      const l = height[y * N + ((x - 1 + N) % N)], r = height[y * N + ((x + 1) % N)];
      const u = height[((y - 1 + N) % N) * N + x], d = height[((y + 1) % N) * N + x];
      let nx = (l - r) * strength, ny = (u - d) * strength, nz = 1;
      const len = Math.hypot(nx, ny, nz) || 1;
      nx /= len; ny /= len; nz /= len;
      const o = (y * N + x) * 4;
      nimg.data[o] = (nx * 0.5 + 0.5) * 255;
      nimg.data[o + 1] = (ny * 0.5 + 0.5) * 255;
      nimg.data[o + 2] = (nz * 0.5 + 0.5) * 255;
      nimg.data[o + 3] = 255;
    }
  }
  ng.putImageData(nimg, 0, 0);

  // roughness: the hollow between feathers is duller than the quill
  const rc = document.createElement('canvas');
  rc.width = rc.height = N;
  const rg = rc.getContext('2d');
  const rimg = rg.createImageData(N, N);
  for (let i = 0; i < N * N; i++) {
    const v = 150 + height[i] * 95;      // 150..245 -> never a mirror
    rimg.data[i * 4] = rimg.data[i * 4 + 1] = rimg.data[i * 4 + 2] = v;
    rimg.data[i * 4 + 3] = 255;
  }
  rg.putImageData(rimg, 0, 0);

  const normal = new THREE.CanvasTexture(nc);
  const rough = new THREE.CanvasTexture(rc);
  for (const t of [normal, rough]) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 2; }
  FEATHER = { normal, rough };
  return FEATHER;
}
function featherMat(color, opts) {
  const o = opts || {};
  const f = featherMaps();
  const nm = f.normal.clone(); nm.needsUpdate = true;
  const rm = f.rough.clone(); rm.needsUpdate = true;
  const rx = o.rx || 3, ry = o.ry || 2;
  nm.repeat.set(rx, ry); rm.repeat.set(rx, ry);
  return new THREE.MeshStandardMaterial({
    color: new THREE.Color(color),
    roughness: o.roughness === undefined ? 0.82 : o.roughness,
    metalness: o.metalness || 0,
    normalMap: nm,
    normalScale: new THREE.Vector2(o.ns || 0.55, o.ns || 0.55),
    roughnessMap: rm,
    envMapIntensity: o.env === undefined ? 0.7 : o.env
  });
}

/* two spheres in one buffer: the eyes cost one draw call per bird, not two */
function mergeSimple(list) {
  const gs = list.map(g => (g.index ? g.toNonIndexed() : g));
  let count = 0;
  for (const g of gs) count += g.attributes.position.count;
  const pos = new Float32Array(count * 3), nor = new Float32Array(count * 3), uv = new Float32Array(count * 2);
  let o = 0;
  for (const g of gs) {
    pos.set(g.attributes.position.array, o * 3);
    if (g.attributes.normal) nor.set(g.attributes.normal.array, o * 3);
    if (g.attributes.uv) uv.set(g.attributes.uv.array, o * 2);
    o += g.attributes.position.count;
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  out.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  return out;
}

const GEO = {};
function geos() {
  if (GEO.body) return GEO;
  GEO.body = new THREE.SphereGeometry(1, 18, 13);
  GEO.head = new THREE.SphereGeometry(1, 16, 12);
  GEO.beak = new THREE.ConeGeometry(1, 1, 5);
  GEO.tail = new THREE.ConeGeometry(1, 1, 4);
  GEO.wing = new THREE.BoxGeometry(1, 1, 1);
  GEO.wingRound = new THREE.SphereGeometry(1, 11, 8);
  const eyeL = new THREE.SphereGeometry(1.85, 10, 8); eyeL.translate(-3.1, 1.7, 6.7);
  const eyeR = new THREE.SphereGeometry(1.85, 10, 8); eyeR.translate(3.1, 1.7, 6.7);
  GEO.eyes = mergeSimple([eyeL, eyeR]);
  eyeL.dispose(); eyeR.dispose();
  GEO.shadow = new THREE.PlaneGeometry(1, 1);
  return GEO;
}

function makePigeon(ci, look) {
  const lk = look || randomLook(ci + 1);
  const pal = PALETTE[(lk.p || 0) % PALETTE.length];
  const g = geos();
  const root = new THREE.Group();
  const bodyMat = featherMat(pal.body, { roughness: 0.86, rx: 3, ry: 2, ns: 0.6 });
  const headMat = featherMat(pal.head, { roughness: 0.5, rx: 3, ry: 2.4, ns: 0.22, env: 1.0 });
  const wingMat = featherMat(pal.wing, { roughness: 0.9, rx: 5, ry: 1.2, ns: 0.8 });
  const beakMat = new THREE.MeshStandardMaterial({ color: 0xe8a24a, roughness: 0.34, metalness: 0.08 });

  const body = new THREE.Mesh(g.body, bodyMat);
  body.scale.set(10.5, 8.6, 17);
  body.position.y = 9.2;
  root.add(body);
  const belly = new THREE.Mesh(g.body, featherMat(0xd8dee6, { roughness: 0.62, rx: 2, ry: 2, ns: 0.25, env: 1.0 }));
  belly.scale.set(6.2, 3.4, 9);
  belly.position.set(0, 6.4, 2);
  root.add(belly);

  const tailMat = featherMat(pal.wing, { roughness: 0.88, rx: 6, ry: 1, ns: 0.9 });
  const tail = new THREE.Mesh(g.wing, tailMat);
  tail.scale.set(10.5, 1.3, 19);
  tail.rotation.x = -0.16;
  tail.position.set(0, 8.6, -17.5);
  root.add(tail);

  const headGroup = new THREE.Group();
  headGroup.position.set(0, 15.5, 11);
  const head = new THREE.Mesh(g.head, headMat);
  head.scale.setScalar(7.8);
  headGroup.add(head);
  const beak = new THREE.Mesh(g.beak, beakMat);
  beak.scale.set(2.6, 7.5, 2.6);
  beak.rotation.x = Math.PI / 2;
  beak.position.set(0, -0.6, 9);
  headGroup.add(beak);
  // eyes: a dark bead plus a tiny emissive glint, which is most of what makes a
  // low-poly bird read as a character rather than a shape
  const eyeMat = new THREE.MeshStandardMaterial({ color: 0x14120f, roughness: 0.08, metalness: 0.25, envMapIntensity: 1.6 });
  const eyes = new THREE.Mesh(g.eyes, eyeMat);
  headGroup.add(eyes);
  // sunglasses (gun out)
  const glasses = new THREE.Mesh(g.wing, new THREE.MeshStandardMaterial({ color: 0x14151a, roughness: 0.12, metalness: 0.35 }));
  glasses.scale.set(11.4, 2.6, 1.6);
  glasses.position.set(0, 1.7, 7.2);
  glasses.visible = false;
  headGroup.add(glasses);
  root.add(headGroup);

  const wl = new THREE.Mesh(g.wingRound, wingMat);
  wl.scale.set(3.4, 2.2, 13.2);
  wl.position.set(-8.4, 10.6, 0);
  root.add(wl);
  const wr = new THREE.Mesh(g.wingRound, wingMat);
  wr.scale.set(3.4, 2.2, 13.2);
  wr.position.set(8.4, 10.6, 0);
  root.add(wr);

  const legMat = new THREE.MeshStandardMaterial({ color: 0xd98a3f, roughness: 0.75 });
  const legL = new THREE.Mesh(g.wing, legMat);
  legL.scale.set(1.5, 6.4, 1.5);
  legL.position.set(-4, 3.2, 1);
  root.add(legL);
  const legR = legL.clone();
  legR.position.x = 4;
  root.add(legR);

  const barMat = new THREE.MeshStandardMaterial({ color: 0xc9d2dc });
  const bl = new THREE.Mesh(g.wing, barMat);
  bl.scale.set(1.6, 0.7, 9);
  bl.position.set(-9.4, 12.4, 1);
  root.add(bl);
  const br = new THREE.Mesh(g.wing, barMat);
  br.scale.set(1.6, 0.7, 9);
  br.position.set(9.4, 12.4, 1);
  root.add(br);

  const shadow = new THREE.Mesh(g.shadow, new THREE.MeshBasicMaterial({ map: R3D.shadowTex, transparent: true, depthWrite: false }));
  shadow.rotation.x = -Math.PI / 2;
  shadow.scale.set(34, 34, 1);
  shadow.position.y = 0.6;
  root.add(shadow);

  /* ---- clothes ---- */
  const hatCols = [0, 0xc0392b, 0x2d6cdf, 0xf1c40f, 0x55606b];
  if (lk.h) {
    const hm = new THREE.MeshStandardMaterial({ color: hatCols[lk.h] || 0xc0392b, roughness: 0.72, metalness: 0.02, envMapIntensity: 0.5 });
    if (lk.h === 1) {
      const dome = new THREE.Mesh(new THREE.SphereGeometry(8.6, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2), hm);
      dome.position.set(0, 2.2, 0);
      headGroup.add(dome);
      const brim = new THREE.Mesh(new THREE.BoxGeometry(14, 1.8, 8), hm);
      brim.position.set(0, 2.4, 7);
      headGroup.add(brim);
    } else if (lk.h === 2) {
      const dome = new THREE.Mesh(new THREE.SphereGeometry(8.3, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2), hm);
      dome.position.set(0, 2, 0);
      dome.scale.y = 1.35;
      headGroup.add(dome);
      const pom = new THREE.Mesh(new THREE.SphereGeometry(3.2, 8, 6), hm);
      pom.position.set(0, 12.5, 0);
      headGroup.add(pom);
    } else if (lk.h === 3) {
      const cone = new THREE.Mesh(new THREE.ConeGeometry(6.8, 15, 12), hm);
      cone.position.set(0, 10, 0);
      headGroup.add(cone);
    } else {
      const shell = new THREE.Mesh(new THREE.SphereGeometry(9.1, 14, 10, 0, Math.PI * 2, 0, Math.PI / 1.75),
        new THREE.MeshStandardMaterial({ color: 0x5b6672, roughness: 0.32, metalness: 0.65 }));
      shell.position.set(0, 1.6, 0);
      headGroup.add(shell);
    }
  }
  if (lk.n) {
    const neckCols = [0, 0xd94f3d, 0x2f3b4a, 0xe0b23c];
    const nm = new THREE.MeshStandardMaterial({ color: neckCols[lk.n] || 0xd94f3d, roughness: 0.95, envMapIntensity: 0.35 });
    if (lk.n === 1) {
      const ring = new THREE.Mesh(new THREE.TorusGeometry(7.6, 2.6, 8, 18), nm);
      ring.rotation.x = Math.PI / 2;
      ring.position.set(0, 12.6, 4);
      root.add(ring);
      const tail = new THREE.Mesh(new THREE.BoxGeometry(3.4, 9, 1.6), nm);
      tail.position.set(5.5, 8.5, 6);
      root.add(tail);
    } else if (lk.n === 2) {
      const knot = new THREE.Mesh(new THREE.BoxGeometry(4.4, 3.4, 2), nm);
      knot.position.set(0, 12.4, 8.5);
      root.add(knot);
      const l = new THREE.Mesh(new THREE.BoxGeometry(6, 3, 1.6), nm);
      l.position.set(-4.4, 10.6, 8.2); l.rotation.z = 0.35;
      root.add(l);
      const r = l.clone(); r.position.x = 4.4; r.rotation.z = -0.35;
      root.add(r);
    } else {
      const band = new THREE.Mesh(new THREE.TorusGeometry(7.4, 2.2, 8, 18), nm);
      band.rotation.x = Math.PI / 2;
      band.position.set(0, 12.8, 3);
      root.add(band);
    }
  }
  if (lk.w) {
    const wearCols = [0, 0x2f6f4f, 0x2b2b2b, 0x8e3b8e];
    const wm = new THREE.MeshStandardMaterial({ color: wearCols[lk.w] || 0x2f6f4f, roughness: 1.0, envMapIntensity: 0.3 });
    const vest = new THREE.Mesh(new THREE.CylinderGeometry(10.4, 10.9, 11, 14, 1, true), wm);
    vest.position.set(0, 9.6, -1);
    vest.scale.z = 1.28;
    root.add(vest);
    if (lk.w === 2) {
      const strap = new THREE.Mesh(new THREE.BoxGeometry(20, 1.8, 2), wm);
      strap.position.set(0, 13.6, 0);
      root.add(strap);
    }
  }

  root.scale.setScalar(1.18);
  root.userData = { headGroup, glasses, wl, wr, body, tail, legL, legR, shadow };
  return root;
}

function buildWorldMeshes() {
  if (roofGroup) { R3D.scene.remove(roofGroup); roofGroup = null; }
  const grp = new THREE.Group();
  const M = 150; // roof apron beyond the playable area, keeps walls out of frame
  const W2 = 640 + M * 2, H2 = 1150 + M * 2;
  const cx = 360, cz = 675; // roof centre in game coords

  const roof = new THREE.Mesh(
    new THREE.PlaneGeometry(W2, H2, 1, 1),
    new THREE.MeshStandardMaterial({ map: tileTexture(), roughness: 0.94, metalness: 0.02 })
  );
  roof.rotation.x = -Math.PI / 2;
  roof.position.set(cx, 0, cz);
  grp.add(roof);

  // parapet walls
  const parMat = new THREE.MeshStandardMaterial({ color: COL.parapet });
  const copMat = new THREE.MeshStandardMaterial({ color: COL.coping });
  const addWall = (w, d, x, z) => {
    const wall = new THREE.Mesh(new THREE.BoxGeometry(w, 26, d), parMat);
    wall.position.set(x, 13, z);
    grp.add(wall);
    const cop = new THREE.Mesh(new THREE.BoxGeometry(w, 5, d + 3), copMat);
    cop.position.set(x, 27, z);
    grp.add(cop);
  };
  addWall(W2 + 30, 26, cx, cz - H2 / 2 - 10);
  addWall(W2 + 30, 26, cx, cz + H2 / 2 + 10);
  addWall(26, H2 + 30, cx - W2 / 2 - 10, cz);
  addWall(26, H2 + 30, cx + W2 / 2 + 10, cz);

  // obstacles: instanced per kind, so the whole roof of props costs a handful of
  // draw calls instead of one mesh and one material per box
  const dummy = new THREE.Object3D();
  const kindCol = { chimney: COL.brick, ac: 0xa8b0b6, vent: 0x6f6a63, crate: COL.glass };
  const byKind = {}, caps = [], grills = [];
  for (const o of G.obs) {
    if (o.t === 'c') {
      const tank = new THREE.Mesh(new THREE.CylinderGeometry(o.r, o.r, 58, 14, 1), new THREE.MeshStandardMaterial({ color: COL.metal, roughness: 0.42, metalness: 0.65 }));
      tank.position.set(o.x, 29, o.y);
      grp.add(tank);
      const top = new THREE.Mesh(new THREE.CylinderGeometry(o.r * 1.03, o.r * 1.03, 5, 14, 1), new THREE.MeshStandardMaterial({ color: 0x7e8891, roughness: 0.35, metalness: 0.7 }));
      top.position.set(o.x, 60, o.y);
      grp.add(top);
      continue;
    }
    const h = o.kind === 'chimney' ? 34 : o.kind === 'ac' ? 20 : o.kind === 'vent' ? 9 : 7;
    const k = o.kind || 'crate';
    (byKind[k] = byKind[k] || []).push({ x: o.x + o.w / 2, z: o.y + o.h / 2, w: o.w, h: h, d: o.h });
    if (k === 'chimney') caps.push({ x: o.x + o.w / 2, z: o.y + o.h / 2, w: o.w * 0.34, d: o.h * 0.34, y: h + 2 });
    if (k === 'ac') grills.push({ x: o.x + o.w / 2, z: o.y + o.h / 2, w: o.w * 0.86, d: o.h * 0.86, y: h + 1 });
  }
  const addInstanced = (geo, mat, list, place) => {
    if (!list.length) return;
    const inst = new THREE.InstancedMesh(geo, mat, list.length);
    list.forEach((it, i) => { place(it); dummy.updateMatrix(); inst.setMatrixAt(i, dummy.matrix); });
    inst.instanceMatrix.needsUpdate = true;
    grp.add(inst);
  };
  const unitBox = new THREE.BoxGeometry(1, 1, 1);
  for (const k in byKind) {
    addInstanced(unitBox, new THREE.MeshStandardMaterial({ color: kindCol[k] || COL.glass, roughness: 0.82 }),
      byKind[k], it => { dummy.position.set(it.x, it.h / 2, it.z); dummy.scale.set(it.w, it.h, it.d); });
  }
  addInstanced(unitBox, new THREE.MeshStandardMaterial({ color: 0x7a452e }), caps,
    it => { dummy.position.set(it.x, it.y, it.z); dummy.scale.set(it.w, 3, it.d); });
  addInstanced(unitBox, new THREE.MeshStandardMaterial({ color: 0x7f878d }), grills,
    it => { dummy.position.set(it.x, it.y, it.z); dummy.scale.set(it.w, 2, it.d); });

  // emission: a rooftop sign and corner lamps that come up as the light goes
  const signMat = new THREE.MeshBasicMaterial({ map: signTexture(), transparent: true, opacity: 0.8, depthWrite: false, fog: false });
  const sign = new THREE.Mesh(new THREE.PlaneGeometry(210, 66), signMat);
  sign.position.set(cx, 60, cz - H2 / 2 + 4);
  grp.add(sign);
  const postMat = new THREE.MeshStandardMaterial({ color: 0x2b2b30, roughness: 0.7, metalness: 0.4 });
  for (const px of [cx - 88, cx + 88]) {
    const post = new THREE.Mesh(unitBox, postMat);
    post.scale.set(5, 44, 5);
    post.position.set(px, 22, cz - H2 / 2 + 6);
    grp.add(post);
  }
  R3D.sky = R3D.sky || {};
  R3D.sky.signMat = signMat;

  const lampMat = new THREE.MeshStandardMaterial({ color: 0x3b3b42, emissive: 0xffb066, emissiveIntensity: 0.35, roughness: 0.6 });
  const poleMat = new THREE.MeshStandardMaterial({ color: 0x33343a, roughness: 0.7, metalness: 0.45 });
  for (const [lx, lz] of [[cx - W2 / 2 + 46, cz - H2 / 2 + 46], [cx + W2 / 2 - 46, cz - H2 / 2 + 46],
                          [cx - W2 / 2 + 46, cz + H2 / 2 - 46], [cx + W2 / 2 - 46, cz + H2 / 2 - 46]]) {
    const pole = new THREE.Mesh(unitBox, poleMat);
    pole.scale.set(6, 96, 6);
    pole.position.set(lx, 48, lz);
    grp.add(pole);
    const head = new THREE.Mesh(new THREE.SphereGeometry(9, 10, 8), lampMat);
    head.position.set(lx, 100, lz);
    grp.add(head);
  }
  R3D.sky.lampMat = lampMat;

  // volumetric light on the roof: shafts crossing the floor, only after dusk starts
  const floorMat = new THREE.MeshBasicMaterial({ map: shaftTexture(), color: 0xffd2a0, transparent: true,
    opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, fog: false });
  const floorShafts = new THREE.Group();
  for (const [x, z, rot, len] of [[cx - 120, cz - 120, -0.5, 900], [cx + 90, cz + 160, -0.5, 1000], [cx + 240, cz - 260, -0.5, 700]]) {
    const q = new THREE.Mesh(new THREE.PlaneGeometry(len, 190), floorMat);
    q.rotation.set(-Math.PI / 2, 0, rot);
    q.position.set(x, 0.8, z);
    floorShafts.add(q);
  }
  grp.add(floorShafts);
  R3D.sky.floorMat = floorMat;

  const dish = new THREE.Mesh(new THREE.SphereGeometry(26, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2.6), new THREE.MeshStandardMaterial({ color: 0xd9d4c8 }));
  dish.position.set(600, 30, 220);
  dish.rotation.set(1.1, 0.5, 0);
  grp.add(dish);

  // crumb piles as flat discs with dots
  if (G.piles) {
    const crumbMat = new THREE.MeshBasicMaterial({ color: 0xe6c58c, transparent: true, opacity: 0.9 });
    let total = 0;
    for (const pl of G.piles) total += pl.n;
    if (total) {
      const inst = new THREE.InstancedMesh(new THREE.SphereGeometry(1.9, 5, 4), crumbMat, total);
      let i = 0;
      for (const pl of G.piles) {
        for (let k = 0; k < pl.n; k++) {
          const a = pl.seed + k * 1.9, rr = 4 + (k % 4) * 4.5;
          dummy.position.set(pl.x + Math.cos(a) * rr, 1.2, pl.y + Math.sin(a) * rr);
          dummy.scale.set(1, 1, 1);
          dummy.rotation.set(0, 0, 0);
          dummy.updateMatrix();
          inst.setMatrixAt(i++, dummy.matrix);
        }
      }
      inst.instanceMatrix.needsUpdate = true;
      grp.add(inst);
    }
  }

  grp.position.set(-360, 0, -675);
  grp.traverse(function (o) { if (o.isMesh) { o.receiveShadow = true; o.castShadow = true; } });
  roof.castShadow = false;
  R3D.scene.add(grp);
  roofGroup = grp;
  worldRef = G.obs;
}

function buildFlockMeshes() {
  for (const m of flockMeshes) R3D.scene.remove(m);
  flockMeshes = [];
  for (let i = 0; i < G.flock.length; i++) {
    const m = makePigeon(G.flock[i].ci, G.flock[i].look);
    R3D.scene.add(m);
    flockMeshes.push(m);
  }
  if (theirMesh) { R3D.scene.remove(theirMesh); theirMesh = null; }
  if (myMesh) { R3D.scene.remove(myMesh); myMesh = null; }
  if (G.them) { theirMesh = makePigeon(G.them.ci, G.them.look); R3D.scene.add(theirMesh); }
  if (G.me) {
    myMesh = makePigeon(G.me.ci, G.me.look);
    R3D.scene.add(myMesh);
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(19, 23, 22),
      new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.32, side: THREE.DoubleSide })
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.9;
    myMesh.add(ring);
  }
  flockRef = G.flock;
}

/* ---------- per frame ---------- */
function posePigeon(mesh, p, t, isMine) {
  if (!mesh) return;
  mesh.visible = p.alive && !(isMine && G.view === 'first');
  mesh.position.set(p.x - 360, 0, p.y - 675);
  mesh.rotation.y = Math.atan2(Math.cos(p.dir), Math.sin(p.dir));

  const ud = mesh.userData;
  const flying = !!p.flying;
  const pecking = (p.st === 2 || (isMine ? G.pecking : !!p.peckAnim)) && !flying;
  const hop = p.st === 3;
  const flap = p.st === 4 || flying;
  const walking = !flying && (p.st === 1 || (isMine && p.speed > 10) || (!isMine && p.moving));

  const bob = flying ? Math.sin(p.ph * 5) * 2.2 : (hop ? Math.abs(Math.sin(p.ph * 22)) * 4 : 0);
  const alt = 34 * (p.alt === undefined ? (flying ? 1 : 0) : p.alt);
  mesh.position.y = bob + alt;
  mesh.rotation.z = flying ? Math.sin(p.ph * 3.2) * 0.05 : (walking ? Math.sin(p.ph * 11) * 0.07 : 0);
  if (mesh.userData.shadow) {
    mesh.userData.shadow.position.y = 0.6 - mesh.position.y;
    const sh = flying ? 1.35 : 1;
    mesh.userData.shadow.scale.set(34 * sh, 34 * sh, 1);
  }

  if (ud.headGroup) {
    const peckAmt = pecking ? (Math.sin(p.ph * 9) * 0.5 + 0.5) : 0;
    ud.headGroup.rotation.x = peckAmt * 0.9;
    ud.headGroup.position.z = 10 + peckAmt * 3;
    ud.headGroup.position.y = 15 - peckAmt * 2.5;
  }
  if (ud.glasses) ud.glasses.visible = !!(p.gun || (p.tellT || 0) > 0);
  if (ud.wl && ud.wr) {
    const f = flying ? Math.sin(p.ph * 30) * 0.75 : (flap ? Math.sin(p.ph * 26) * 0.9 : 0);
    ud.wl.rotation.z = f;
    ud.wr.rotation.z = -f;
  }
  if (ud.legL && ud.legR) {
    const sw = walking ? Math.sin(p.ph * 11) * 2.6 : 0;
    ud.legL.visible = ud.legR.visible = !flying;
    ud.legL.position.z = 1 + sw;
    ud.legR.position.z = 1 - sw;
    ud.legL.position.y = 3.2 + Math.max(0, sw) * 0.5;
    ud.legR.position.y = 3.2 + Math.max(0, -sw) * 0.5;
  }
  if (ud.tail) {
    ud.tail.rotation.z = walking ? Math.sin(p.ph * 11 + 1) * 0.12 : Math.sin(p.ph * 2) * 0.05;
  }
}

function updateCamera(dt) {
  const p = G.me;
  if (!p) return;
  if (G.view === 'first') {
    if (camYaw === null) { camYaw = p.dir; camPitch = -0.34; }
    p.dir = camYaw;
    R3D.yaw = camYaw;
    R3D.pitch = camPitch;
    const cx = p.x - 360 + Math.cos(camYaw) * 7;
    const cz = p.y - 675 + Math.sin(camYaw) * 7;
    const cp = Math.cos(camPitch), sp = Math.sin(camPitch);
    R3D.camera.position.set(cx, 42, cz);
    R3D.camera.lookAt(cx + Math.cos(camYaw) * cp * 150, 42 + sp * 150, cz + Math.sin(camYaw) * cp * 150);
    camInit = false;
    return;
  }
  camYaw = null;
  const tx = p.x - 360, tz = p.y - 675;
  const V = R3D.view;
  if (!camInit) {
    camTarget.set(tx, 0, tz);
    camPos.set(tx, V.height, tz + V.zoff);
    camInit = true;
  }
  const f = V.foot || { far: V.frameZ / 2, near: V.frameZ / 2, hx: V.frameX / 2 };
  const cx0 = PLAY.x0 - 360, cx1 = PLAY.x1 - 360;
  const cz0 = PLAY.y0 - 675, cz1 = PLAY.y1 - 675;
  const limX0 = cx0 + f.hx, limX1 = cx1 - f.hx;
  const limZ0 = cz0 + f.far, limZ1 = cz1 - f.near;
  _tmp.set(
    limX0 <= limX1 ? Math.max(limX0, Math.min(limX1, tx)) : (cx0 + cx1) / 2,
    0,
    limZ0 <= limZ1 ? Math.max(limZ0, Math.min(limZ1, tz)) : (cz0 + cz1) / 2
  );
  camTarget.lerp(_tmp, Math.min(1, dt * 7));
  _want.set(camTarget.x, V.height, camTarget.z + V.zoff);
  camPos.lerp(_want, Math.min(1, dt * 5));
  R3D.camera.position.copy(camPos);
  R3D.camera.lookAt(camTarget.x, 0, camTarget.z);
}


R3D.look = function (dyaw, dpitch) {
  if (G.view !== 'first') return;
  if (camYaw === null) camYaw = G.me ? G.me.dir : 0;
  camYaw += dyaw;
  camPitch = Math.max(-0.78, Math.min(0.62, camPitch - dpitch));
};

let previewMesh = null;
R3D.previewLook = function (look) {
  if (!R3D.ready) return;
  if (previewMesh) { R3D.scene.remove(previewMesh); previewMesh = null; }
  previewMesh = makePigeon(0, look);
  previewMesh.position.set(0, 0, 0);
  R3D.scene.add(previewMesh);
  R3D.previewOn = true;
};
R3D.previewOff = function () {
  R3D.previewOn = false;
  if (previewMesh) { R3D.scene.remove(previewMesh); previewMesh = null; }
};

function frame() {
  if (!R3D.ready) return;
  if (R3D.previewOn) {
    const tt = performance.now() / 1000;
    if (previewMesh) previewMesh.rotation.y = Math.PI * 0.18 + Math.sin(tt * 0.45) * 0.55;
    R3D.camera.position.set(6, 34, 96);
    R3D.camera.lookAt(0, 12, 0);
    R3D.renderer.render(R3D.scene, R3D.camera);
    return;
  }
  if (!G.running && G.screen !== 'play') return;
  if (G.obs !== worldRef) buildWorldMeshes();
  if (G.flock !== flockRef) buildFlockMeshes();

  const t = performance.now() / 1000;
  if (R3D.sun && R3D.hemi) {
    const left = G.running ? Math.max(0, Math.min(1, G.timeLeft / ROUND_TIME)) : 1;
    const dusk = 1 - left;
    R3D.sun.intensity = 2.25 - dusk * 1.35;
    R3D.sun.color.setRGB(1, 0.95 - dusk * 0.22, 0.85 - dusk * 0.42);
    R3D.hemi.intensity = 1.05 - dusk * 0.45;
    R3D.renderer.toneMappingExposure = 1.08 - dusk * 0.16;
    if (R3D.scene) R3D.scene.backgroundIntensity = 1 - dusk * 0.42;
    const sky = R3D.sky;
    if (sky) {
      if (sky.shaftMat) sky.shaftMat.opacity = 0.08 + dusk * 0.26;
      if (sky.glowMat) {
        sky.glowMat.opacity = 0.5 + dusk * 0.35;
        sky.glowMat.color.setRGB(1, 0.88 - dusk * 0.22, 0.72 - dusk * 0.3);
      }
      if (sky.signMat) sky.signMat.opacity = 0.62 + dusk * 0.38;
      if (sky.lampMat) sky.lampMat.emissiveIntensity = 0.3 + dusk * 2.4;
      if (sky.floorMat) sky.floorMat.opacity = dusk * dusk * 0.17;
    }
  }
  for (let i = 0; i < G.flock.length; i++) {
    const p = G.flock[i];
    if (!p) continue;
    if (flockMeshes[i]) posePigeon(flockMeshes[i], p, t, false);
  }
  if (G.them) posePigeon(theirMesh, G.them, t, false);
  if (G.me) posePigeon(myMesh, G.me, t, true);

  updateCamera(1 / 60);
  if (aimGroup) {
    const show = !!(G.me && G.me.alive && G.me.gun && G.view !== 'first' && G.running);
    aimGroup.visible = show;
    if (show) {
      let ax = null, ay = null;
      if (G.input.active) { ax = G.input.tx; ay = G.input.ty; }
      else if (G.lastTap && performance.now() - (G.lastTapAt || 0) < 8000) { ax = G.lastTap.x; ay = G.lastTap.y; }
      if (ax == null) { ax = G.me.x + Math.cos(G.me.dir) * 150; ay = G.me.y + Math.sin(G.me.dir) * 150; }
      aimGroup.position.set(ax - 360, 1.2, ay - 675);
    }
  }
  updateFx3();
  updateBeacons(t);
  R3D.renderer.render(R3D.scene, R3D.camera);
  drawMinimap();
}

/* ---------- 3d fx: bullets, muzzle flash, rings, crumbs ---------- */
function glowTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d');
  const rg = g.createRadialGradient(32, 32, 1, 32, 32, 31);
  rg.addColorStop(0, 'rgba(255,255,240,1)');
  rg.addColorStop(0.35, 'rgba(255,196,110,0.85)');
  rg.addColorStop(1, 'rgba(255,120,40,0)');
  g.fillStyle = rg;
  g.fillRect(0, 0, 64, 64);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

const fx3 = { bullets: [], flashes: [], rings: [], crumbs: [], ready: false };
function buildFx3() {
  if (fx3.ready || !R3D.scene) return;
  const bMat = new THREE.MeshStandardMaterial({ color: 0xffe0a0, emissive: 0xffa03a, emissiveIntensity: 2.4, roughness: 0.4, metalness: 0.1 });
  const bGeo = new THREE.BoxGeometry(1, 1, 1);
  for (let i = 0; i < 64; i++) {
    const m = new THREE.Mesh(bGeo, bMat);
    m.scale.set(2.2, 2.2, 16);
    m.visible = false;
    m.castShadow = false;
    R3D.scene.add(m);
    fx3.bullets.push(m);
  }
  const gTex = glowTexture();
  for (let i = 0; i < 6; i++) {
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: gTex, color: 0xffd28a, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true }));
    sp.visible = false;
    R3D.scene.add(sp);
    fx3.flashes.push(sp);
  }
  const rGeo = new THREE.RingGeometry(0.84, 1, 36);
  for (let i = 0; i < 6; i++) {
    const r = new THREE.Mesh(rGeo, new THREE.MeshBasicMaterial({ color: 0xffb066, transparent: true, opacity: 0.6, side: THREE.DoubleSide, depthWrite: false }));
    r.rotation.x = -Math.PI / 2;
    r.visible = false;
    R3D.scene.add(r);
    fx3.rings.push(r);
  }
  const cGeo = new THREE.SphereGeometry(1, 6, 5);
  const cMat = new THREE.MeshStandardMaterial({ color: 0xf2d9a8, roughness: 0.9 });
  for (let i = 0; i < 16; i++) {
    const c = new THREE.Mesh(cGeo, cMat);
    c.scale.setScalar(2.3);
    c.visible = false;
    R3D.scene.add(c);
    fx3.crumbs.push(c);
  }
  /* the tell as the other player sees it: a marker over the bird, and a ring on
     the roof underneath. Not depth-tested, so it reads through a chimney. */
  function markTexture() {
    const c = document.createElement('canvas');
    c.width = c.height = 128;
    const g = c.getContext('2d');
    // a paper badge with a dark rim: white fill so the material colour can tint it
    g.beginPath();
    g.arc(64, 64, 52, 0, 7);
    g.fillStyle = '#ffffff';
    g.fill();
    g.lineWidth = 11;
    g.strokeStyle = 'rgba(24,15,10,.9)';
    g.stroke();
    g.font = '900 82px -apple-system, "Segoe UI", Arial, sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillStyle = '#1a1410';
    g.fillText('!', 64, 70);
    return new THREE.CanvasTexture(c);
  }
  const mk = (col) => {
    const grp = new THREE.Group();
    const spMat = new THREE.SpriteMaterial({ map: markTexture(), color: new THREE.Color(col), transparent: true, depthWrite: false, depthTest: false });
    const sp = new THREE.Sprite(spMat);
    sp.scale.set(44, 44, 1);
    grp.add(sp);
    const ringMat = new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.5, side: THREE.DoubleSide, depthWrite: false });
    const ring = new THREE.Mesh(new THREE.RingGeometry(20, 26, 30), ringMat);
    ring.rotation.x = -Math.PI / 2;
    grp.add(ring);
    grp.visible = false;
    R3D.scene.add(grp);
    return { grp, sp, ring, spMat, ringMat };
  };
  beacons = { me: mk('#ffd166'), them: mk('#ffd166') };
  fx3.ready = true;
}

let beacons = null;

function updateBeacons(t) {
  if (!beacons) return;
  const put = (b, p) => {
    if (!b) return;
    const sus = p ? (p.sus || 0) : 0;
    const lit = !!p && (p.tellT || 0) > 0;
    const fly = !!p && !!p.flying;
    const show = !!p && p.alive !== false && (sus >= 70 || lit || fly);
    b.grp.visible = show;
    if (!show) return;
    const alt = fly ? 34 : 0;
    b.grp.position.set(p.x - 360, alt + 44, p.y - 675);
    const col = fly ? '#9be3ff' : lit ? '#ff7a52' : sus >= 88 ? '#e4572e' : '#ffd166';
    b.spMat.color.set(col);
    b.ringMat.color.set(col);
    const pulse = 1 + Math.sin(t * (fly ? 9 : 6.5)) * 0.13;
    b.sp.scale.set(44 * pulse, 44 * pulse, 1);
    b.ring.position.y = -(alt + 44) + 1.3;
    b.ring.scale.setScalar(fly ? 1.6 : 1);
    b.ringMat.opacity = 0.32 + (0.5 + Math.sin(t * 7) * 0.5) * 0.3;
  };
  put(beacons.them, G.them);
  put(beacons.me, G.me);
}

function updateFx3() {
  if (!fx3.ready) return;
  for (let i = 0; i < fx3.bullets.length; i++) {
    const b = G.bullets[i], m = fx3.bullets[i];
    if (!b) { m.visible = false; continue; }
    m.visible = true;
    m.position.set(b.x - 360, 9, b.y - 675);
    m.rotation.y = Math.PI / 2 - Math.atan2(b.vy, b.vx);
  }
  const t = performance.now() / 1000;
  let fi = 0, ri = 0;
  for (const f of G.fx) {
    const age = t - (f.t0 || t);
    const k = Math.max(0, 1 - age / (f.life || 0.4));
    if (f.t === 'flash' && fi < fx3.flashes.length) {
      const sp = fx3.flashes[fi++];
      sp.visible = true;
      sp.position.set(f.x - 360, 12, f.y - 675);
      sp.scale.setScalar(30 * (0.55 + k * 0.9));
      sp.material.opacity = k;
    } else if ((f.t === 'ring' || f.t === 'ping') && ri < fx3.rings.length) {
      const r = fx3.rings[ri++];
      r.visible = true;
      r.position.set(f.x - 360, 1.4, f.y - 675);
      r.scale.setScalar(Math.max(4, f.r || 8));
      r.material.opacity = 0.6 * k;
      r.material.color.set(f.color || '#ffb066');
    }
  }
  for (let i = fi; i < fx3.flashes.length; i++) fx3.flashes[i].visible = false;
  for (let i = ri; i < fx3.rings.length; i++) fx3.rings[i].visible = false;
  for (let i = 0; i < fx3.crumbs.length; i++) {
    const c = G.crumbs[i], m = fx3.crumbs[i];
    if (!c) { m.visible = false; continue; }
    m.visible = true;
    m.position.set(c.x - 360, 3, c.y - 675);
  }
}

/* ---------- minimap ---------- */
const mini = { cv: null, ctx: null };
function drawMinimap() {
  if (!mini.cv) {
    mini.cv = document.getElementById('minimap');
    if (!mini.cv) return;
    mini.ctx = mini.cv.getContext('2d');
  }
  const g = mini.ctx, w = mini.cv.width, h = mini.cv.height;
  g.clearRect(0, 0, w, h);
  g.fillStyle = 'rgba(20,12,8,.55)';
  g.fillRect(0, 0, w, h);
  const sx = w / 720, sy = h / 1450;
  const dot = (x, y, r, c) => { g.fillStyle = c; g.beginPath(); g.arc(x * sx, y * sy, r, 0, 7); g.fill(); };
  for (const p of G.flock) if (p.alive) dot(p.x, p.y, 1.6, 'rgba(210,215,225,.55)');
  if (G.them && G.them.alive) dot(G.them.x, G.them.y, 1.6, 'rgba(210,215,225,.55)');
  if (G.me && G.me.alive) dot(G.me.x, G.me.y, 2.6, 'rgba(255,255,255,.95)');
  /* what the other player's screen shows when a bird stops looking like a
     pigeon: a blip on the map, and their exact spot when the roof calls it */
  const tn = now();
  const th = G.them;
  if (th && th.alive !== false) {
    const sus = th.sus || 0;
    if (sus >= 70 || th.flying) {
      const k = 0.5 + Math.sin(tn * 7) * 0.5;
      g.fillStyle = th.flying ? 'rgba(155,227,255,' + (0.55 + 0.35 * k) + ')'
                              : 'rgba(255,196,107,' + (0.5 + 0.4 * k) + ')';
      g.beginPath(); g.arc(th.x * sx, th.y * sy, 3.2, 0, 7); g.fill();
      g.strokeStyle = th.flying ? 'rgba(155,227,255,.85)' : 'rgba(255,196,107,.8)';
      g.lineWidth = 1;
      g.beginPath(); g.arc(th.x * sx, th.y * sy, 4.5 + 2.5 * k, 0, 7); g.stroke();
    }
  }
  if (G.spot && tn - G.spot.t < 2.6) {
    const k = 1 - (tn - G.spot.t) / 2.6;
    g.strokeStyle = 'rgba(228,87,46,' + (0.5 + 0.5 * k) + ')';
    g.lineWidth = 1.6;
    g.beginPath(); g.arc(G.spot.x * sx, G.spot.y * sy, 3 + 5 * (1 - k), 0, 7); g.stroke();
    g.fillStyle = 'rgba(228,87,46,' + (0.6 + 0.4 * k) + ')';
    g.beginPath(); g.arc(G.spot.x * sx, G.spot.y * sy, 2.4, 0, 7); g.fill();
  }
  if (G.gunTell && tn - G.gunTell.t < 2.0) {
    const k = 1 - (tn - G.gunTell.t) / 2.0;
    g.fillStyle = 'rgba(228,87,46,' + (0.5 + 0.5 * k) + ')';
    g.beginPath(); g.arc(G.gunTell.x * sx, G.gunTell.y * sy, 3.4 + 3 * k, 0, 7); g.fill();
  }
}

/* ---------- input mapping ---------- */
const ray = new THREE.Raycaster();
const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
function toWorld3D(clientX, clientY) {
  const r = R3D.cv.getBoundingClientRect();
  const nx = ((clientX - r.left) / r.width) * 2 - 1;
  const ny = -((clientY - r.top) / r.height) * 2 + 1;
  ray.setFromCamera({ x: nx, y: ny }, R3D.camera);
  const hit = new THREE.Vector3();
  if (!ray.ray.intersectPlane(plane, hit)) return null;
  return { x: hit.x + 360, y: hit.z + 675 };
}

function onResize() {
  if (!R3D.ready) return;
  layout();
}

R3D.init = init;
R3D.frame = frame;
R3D.toWorld = toWorld3D;
R3D.resize = onResize;
R3D.rebuild = buildWorldMeshes;
window.addEventListener('resize', onResize);

/* modules run after the classic scripts, so initialise here */
if (!R3D.ready) {
  try { init(); } catch (e) { console.warn('3D unavailable, staying 2D', e); }
}
