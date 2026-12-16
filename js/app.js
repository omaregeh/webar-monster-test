// WebAR monster test - main app.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { clone as cloneSkinned } from 'three/addons/utils/SkeletonUtils.js';
import { MARKERS } from './markers-config.js';
import { estimatePose } from './pose.js';
import { OneEuroVec } from './oneeuro.js';
import { createPortal } from './portal.js';
import { createHeart } from './heart.js';
import { createPatient } from './patient.js';

// ============ EASY-TO-EDIT SETTINGS ============
// Field of view of the iPhone 16 main ("1x", 26 mm-equivalent) camera, measured
// across the LONG side of the video picture. If the debug distance reads too
// far, lower this a little; if it reads too close, raise it.
const CAMERA_LONG_SIDE_FOV_DEG = 67;
const DETECT_WIDTH = 640;          // detection runs on a frame this many px wide
const LOST_AFTER_MS = 500;         // hide the monster/portal/menu after this long without the marker
const MONSTER_HEIGHT_IN_MARKER_WIDTHS = 1.5;
// Where the printed sheet is: 'wall' = taped upright on a wall (text at the
// bottom), 'table' = lying flat. On a wall the monster stands upright in front
// of the sheet, facing out of the wall towards you.
const MARKER_MOUNT = 'wall';
// Wall mode: height of the monster's feet, in marker widths from the marker's
// centre. -0.5 = bottom edge of the black square.
const WALL_FEET_AT = -0.5;
const MONSTER_URL = 'models/monster.glb';
// One Euro smoothing (see js/oneeuro.js). Position is measured in marker widths.
const POS_FILTER = { minCutoff: 0.8, beta: 2.0, dCutoff: 1.0 };
const ROT_FILTER = { minCutoff: 0.8, beta: 3.0, dCutoff: 1.0 };

// ---- Void portal: shown ONLY on the medium marker, with the sheet taped to a WALL ----
const PORTAL_MARKER_ID = 1;        // the 100 mm marker. Marker 0 keeps the monster.
// Size of the round hole, in metres, measured across (0.30 = 30 cm). It is
// centred on the black square and may be much bigger than the paper.
const PORTAL_DIAMETER_M = 0.30;
// How fast the dark swirl around the edge turns, in turns per second.
// 0 = still, 0.05 = slow and calm, 0.2 = fast.
const PORTAL_SPIN_SPEED = 0.05;
// How many stars are inside. More = denser sky but more work for the phone.
// 7000 is easy for an iPhone 16; try 3000 on older phones.
const PORTAL_STAR_COUNT = 7000;
// How deep the void goes behind the wall, in metres. Stars are spread over this
// depth: deeper = more stars that barely move when you move. Keep it 2 or more.
const PORTAL_DEPTH_M = 3.0;

// ---- Food menu: shown ONLY on the small marker, with the sheet lying FLAT on a table ----
const BOWL_MARKER_ID = 2;          // the 50 mm marker.
// Dishes, prices, ingredients, label points and bowl sizes are in menu.json.
const MENU_URL = 'menu.json';
// MAIN ROOM LIGHT for the bowl - change this to match your room.
// Picture the sheet lying on the table with its text towards you:
//   elevationDeg: how high the light is. 90 = straight overhead, 45 = halfway, 15 = low (e.g. a window)
//   azimuthDeg:   which side it comes from. 0 = from the far side (top of the page),
//                 90 = from the right, 180 = from behind you, 270 = from the left
const MAIN_LIGHT = { elevationDeg: 55, azimuthDeg: 30 };

// ---- Beating heart: shown ONLY on the heart marker (markers/heart.pdf) ----
// A Table / Wall button switches between the sheet lying flat (heart floats above it)
// and the sheet on a wall or monitor (heart floats in front of it, upright).
const HEART_MARKER_ID = 3;         // the 100 mm marker on markers/heart.pdf
const HEART_URL = 'models/heart.glb';
const HEART_HEIGHT_M = 0.12;       // real heart size: about 12 cm tall
const HEART_HOVER_M = 0.05;        // table: gap between the paper and the bottom of the heart
const HEART_WALL_GAP_M = 0.03;     // wall: gap between the wall and the back of the heart
const HEART_DEFAULT_MOUNT = 'table'; // what the button starts on ('table' or 'wall'); the phone remembers the last choice
const HEART_BPM = 70;              // beats per minute (a resting heart is about 60-80)
const HEART_BEAT_STRENGTH = 0.07;  // how much it squeezes on each beat (0.07 = 7%)
const HEART_SPIN_DEG_PER_S = 12;   // slow turn so you see every side (0 = no turning)

// ---- Dental patient quiz: shown ONLY on the patient marker (markers/patient.pdf), sheet FLAT ----
// A life-size head lies back on the sheet, mouth open. Stand at the sheet's text edge
// (behind the head, like a dentist at 12 o'clock). The quiz says "Tap tooth 36" (FDI numbers).
const PATIENT_MARKER_ID = 6;       // the 100 mm marker on markers/patient.pdf
const PATIENT_URL = 'models/patient.glb';
const QUIZ_LENGTH = 10;            // questions per round
const QUIZ_SPEAK = true;           // read each question out loud (can be muted with the 🔊 button)
// ===============================================

const $ = (id) => document.getElementById(id);
const video = $('video');
const glCanvas = $('gl');
const lostEl = $('lost');
const lostBubble = lostEl.querySelector('.bubble');
const debugEl = $('debug');
const hintEl = $('hint');

// ---------- friendly messages ----------
const isIOS = /iP(hone|ad|od)/.test(navigator.userAgent) ||
  (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const IN_APP_RE = /FBAN|FBAV|FB_IAB|FBIOS|Instagram|\bLine\/|Twitter|LinkedInApp|Snapchat|MicroMessenger|BytedanceWebview|musical_ly|TikTok|Pinterest|KAKAOTALK|Discord/i;
const inAppBrowser = IN_APP_RE.test(navigator.userAgent);

const MESSAGES = {
  https: {
    title: 'This page needs a secure (https) link',
    body: () => `<p>Browsers only allow the camera on secure pages. Please open:</p>
      <span class="url">${httpsUrl()}</span>`,
    retry: 'Open secure link', onRetry: () => { location.href = httpsUrl(); },
  },
  denied: {
    title: 'Camera access is blocked',
    body: () => isIOS ? `<p>To let this page use the camera:</p>
      <ol>
        <li>Tap the <b>aA</b> (or page settings) button on the left of Safari's address bar, then <b>Website Settings</b> &rarr; <b>Camera</b> &rarr; <b>Allow</b>.</li>
        <li>If that's not there: open the iPhone <b>Settings</b> app &rarr; <b>Apps</b> &rarr; <b>Safari</b> &rarr; <b>Camera</b> and choose <b>Ask</b> or <b>Allow</b>.</li>
        <li>Come back here and tap <b>Try again</b> (or reload the page).</li>
      </ol>
      <p class="small">Still blocked? Check Settings &rarr; Screen Time &rarr; Content &amp; Privacy Restrictions &rarr; Allowed Apps &rarr; Camera is on.</p>`
      : `<p>Allow camera access for this site in your browser's site settings (usually the icon next to the address), then tap <b>Try again</b>.</p>`,
    retry: 'Try again', onRetry: () => location.reload(),
  },
  nocamera: {
    title: 'No camera found',
    body: () => `<p>We couldn't find a camera on this device. Please open this page on a phone with a rear camera.</p>`,
    retry: 'Try again', onRetry: () => startAR(),
  },
  busy: {
    title: 'The camera is busy',
    body: () => `<p>Another app or tab might be using the camera. Close it (for example a video call), then tap <b>Try again</b>.</p>`,
    retry: 'Try again', onRetry: () => startAR(),
  },
  webgl: {
    title: '3D graphics are not available',
    body: () => `<p>This browser can't show 3D (WebGL is off or unsupported). Please use an up-to-date Safari or Chrome.</p>
      ${isIOS ? '<p class="small">On iPhone, make sure iOS is up to date. If you changed Safari\'s <b>Advanced &rarr; Feature Flags</b>, reset them.</p>' : ''}`,
    retry: 'Reload', onRetry: () => location.reload(),
  },
  inapp: {
    title: 'Please open this in Safari',
    body: () => `<p>This app's built-in browser doesn't allow the camera. Open the page in <b>Safari</b> (or Chrome):</p>
      <ol>
        <li>Tap the <b>&middot;&middot;&middot;</b> or share button (usually at the top or bottom right).</li>
        <li>Choose <b>Open in Safari</b> / <b>Open in browser</b>.</li>
      </ol>
      <p>Or copy this link into Safari:</p><span class="url">${location.href.split('#')[0]}</span>`,
    retry: 'Copy link', onRetry: copyLink,
    alt: 'Try here anyway', onAlt: () => { hideMessage(); startAR(true); },
  },
  generic: {
    title: 'Something went wrong',
    body: (detail) => `<p>We couldn't start the camera.</p><p class="small">${escapeHtml(detail || '')}</p>`,
    retry: 'Try again', onRetry: () => location.reload(),
  },
};

function httpsUrl() { return 'https://' + location.host + location.pathname + location.search; }
function escapeHtml(s) { return String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])); }
async function copyLink() {
  const url = location.href.split('#')[0];
  try { await navigator.clipboard.writeText(url); $('msgRetry').textContent = 'Copied!'; }
  catch { prompt('Copy this link:', url); }
}

function showMessage(key, detail) {
  const m = MESSAGES[key];
  $('msgTitle').textContent = m.title;
  $('msgBody').innerHTML = m.body(detail);
  $('msgRetry').textContent = m.retry;
  $('msgRetry').onclick = m.onRetry;
  const alt = $('msgAlt');
  alt.hidden = !m.alt;
  if (m.alt) { alt.textContent = m.alt; alt.onclick = m.onAlt; }
  $('start').hidden = true;
  $('message').hidden = false;
}
function hideMessage() { $('message').hidden = true; }

function hasWebGL() {
  try {
    const c = document.createElement('canvas');
    return !!(window.WebGLRenderingContext && (c.getContext('webgl2') || c.getContext('webgl')));
  } catch { return false; }
}

// ---------- 3D scene ----------
let renderer, scene, camera3d, anchor, monsterHolder, mainMixer, mainMaterials = [], shadowBlob;
let lostRenderer, lostScene, lostCamera, lostMixer;
let monsterLights, activeModel = 'monster', portal = null, heart = null, patient = null, mirrorRenderer = null;
let bowlLights, bowlSun, bowlHemi, bowlShadowCatcher, pmrem;
let modelHeight = 1, modelBackZ = 0, modelDepth = 1;
let lastFrameMs = performance.now();

async function initThree() {
  renderer = new THREE.WebGLRenderer({ canvas: glCanvas, alpha: true, antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setClearColor(0x000000, 0);
  scene = new THREE.Scene();
  camera3d = new THREE.PerspectiveCamera(50, 1, 0.01, 50);
  // The monster's lights (unchanged). The bowl has its own room-matched lights.
  monsterLights = new THREE.Group();
  monsterLights.add(new THREE.HemisphereLight(0xffffff, 0x444466, 2.2));
  const sun = new THREE.DirectionalLight(0xffffff, 2.0);
  sun.position.set(0.5, 1, 1.5);
  monsterLights.add(sun);
  scene.add(monsterLights);

  // anchor = the marker. Its +Z axis sticks out of the paper.
  anchor = new THREE.Group();
  anchor.matrixAutoUpdate = true;
  anchor.visible = false;
  scene.add(anchor);
  // holder orients the Y-up, +Z-facing model relative to the marker:
  //  wall:  model up = top of the page (marker +Y), facing out of the wall (+Z)
  //  table: model up = out of the paper (marker +Z), facing the page's bottom edge
  // void portal (marker PORTAL_MARKER_ID), always wall mode: hole in the plane of the sheet
  portal = createPortal({ diameterM: PORTAL_DIAMETER_M, spinSpeed: PORTAL_SPIN_SPEED,
    starCount: PORTAL_STAR_COUNT, depthM: Math.max(2, PORTAL_DEPTH_M) });
  portal.group.visible = false;
  anchor.add(portal.group);

  // beating heart (marker HEART_MARKER_ID), always table mode; its model loads in the background
  heart = createHeart({ url: HEART_URL, heightM: HEART_HEIGHT_M, hoverM: HEART_HOVER_M,
    wallGapM: HEART_WALL_GAP_M, mount: loadHeartMount(), bpm: HEART_BPM, beatStrength: HEART_BEAT_STRENGTH, spinDegPerSec: HEART_SPIN_DEG_PER_S });
  heart.group.visible = false;
  anchor.add(heart.group);

  // dental patient (marker PATIENT_MARKER_ID), table mode; loads in the background
  patient = createPatient({ url: PATIENT_URL });
  patient.group.visible = false;
  anchor.add(patient.group);
  mirrorRenderer = new THREE.WebGLRenderer({ canvas: $('mirror'), antialias: true, alpha: false });
  mirrorRenderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  mirrorRenderer.setSize(150, 150, false);
  mirrorRenderer.setClearColor(0x5a2a2a, 1);

  monsterHolder = new THREE.Group();
  if (MARKER_MOUNT === 'table') monsterHolder.rotation.x = Math.PI / 2;
  anchor.add(monsterHolder);

  const gltf = await new GLTFLoader().loadAsync(MONSTER_URL);
  const idleClip = THREE.AnimationClip.findByName(gltf.animations, 'Idle') || gltf.animations[0];
  const waveClip = THREE.AnimationClip.findByName(gltf.animations, 'Wave') || idleClip;

  // Main monster (own materials so it can fade independently)
  const main = gltf.scene;
  main.traverse((o) => {
    if (o.isMesh) {
      o.frustumCulled = false;
      o.material = o.material.clone();
      mainMaterials.push(o.material);
    }
  });
  mainMixer = new THREE.AnimationMixer(main);
  mainMixer.clipAction(idleClip).play();
  mainMixer.update(0);
  main.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(main);
  modelHeight = Math.max(0.001, box.max.y - Math.min(0, box.min.y));
  modelBackZ = Math.max(0, -box.min.z);  // how far the model reaches behind its feet
  modelDepth = box.max.z - box.min.z;
  monsterHolder.add(main);

  // soft round shadow under the feet
  const sc = document.createElement('canvas');
  sc.width = sc.height = 128;
  const g = sc.getContext('2d');
  const grad = g.createRadialGradient(64, 64, 4, 64, 64, 64);
  grad.addColorStop(0, 'rgba(0,0,0,0.55)');
  grad.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 128, 128);
  shadowBlob = new THREE.Mesh(new THREE.PlaneGeometry(1, 1),
    new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(sc), transparent: true, depthWrite: false }));
  anchor.add(shadowBlob);
  mainMaterials.push(shadowBlob.material);

  // Second copy for the "look back" overlay, waving at you
  lostRenderer = new THREE.WebGLRenderer({ canvas: $('lostgl'), alpha: true, antialias: true });
  lostRenderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  lostRenderer.setSize(160, 200, false);
  lostScene = new THREE.Scene();
  lostScene.add(new THREE.HemisphereLight(0xffffff, 0x444466, 2.4));
  const sun2 = new THREE.DirectionalLight(0xffffff, 1.8);
  sun2.position.set(0.5, 1, 2);
  lostScene.add(sun2);
  const buddy = cloneSkinned(gltf.scene);
  buddy.traverse((o) => {
    if (o.isMesh) {
      o.frustumCulled = false;
      // own opaque materials: the main monster's materials fade out when lost
      o.material = o.material.clone();
      o.material.transparent = false;
      o.material.opacity = 1;
    }
  });
  buddy.rotation.y = -0.35; // slight turn, still facing you
  lostScene.add(buddy);
  lostMixer = new THREE.AnimationMixer(buddy);
  lostMixer.clipAction(waveClip).play();
  const h = modelHeight;
  lostCamera = new THREE.PerspectiveCamera(30, 160 / 200, 0.1, 100);
  lostCamera.position.set(0, h * 0.55, h * 3.4);
  lostCamera.lookAt(0, h * 0.48, 0);
}

// ---------- food menu (marker BOWL_MARKER_ID, table mode) ----------
// Dishes (name, price, model, real size, ingredients and label points) come
// from menu.json, so the menu can be edited without touching code.
// Everything loads in the background so the monster can start right away.
let menu = null, dishes = [], dishIndex = 0, dishAnim = null;
const DISH_ANIM_S = 0.35;   // carousel animation length
const DISH_SLIDE_M = 0.10;  // how far a dish slides sideways while changing (metres)

async function initMenu() {
  const res = await fetch(MENU_URL, { cache: 'no-cache' });
  if (!res.ok) throw new Error(`${MENU_URL}: HTTP ${res.status}`);
  menu = await res.json();
  dishes = menu.dishes.map((data) => ({ data, holder: null, fit: null, materials: [], contact: null,
    labelPts: [], corners: [], fade: 0, offset: 0, error: null }));
  initBowlLights();
  buildMenuUi();
  setActiveModel(activeModel);
  showDish(0, 0);
  for (const dish of dishes) { // first dish first, so it appears soonest
    try { await loadDish(dish); } catch (e) { dish.error = (e && e.message) || String(e); console.error(e); }
    updateDishInfo();
  }
}

async function loadDish(dish) {
  const d = dish.data;
  const gltf = await new GLTFLoader().loadAsync(d.model);
  const model = gltf.scene;
  model.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(model);
  const size = box.getSize(new THREE.Vector3());
  const center = box.getCenter(new THREE.Vector3());
  const W = Math.max(size.x, size.z);  // model units per bowl width
  const s = d.widthM / W;

  const contactTex = bakeContactShadow(model, box);
  model.position.set(-center.x, -box.min.y, -center.z); // centred, bottom on the paper
  model.traverse((o) => {
    if (o.isMesh) {
      o.frustumCulled = false;
      o.castShadow = true;
      o.receiveShadow = true;
      if (envRT) o.material.envMap = envRT.texture;
      dish.materials.push(o.material);
    }
  });
  const fit = new THREE.Group();     // model units -> metres
  fit.scale.setScalar(s);
  fit.add(model);
  // soft contact shadow, baked once from the bowl's shape (the bowl doesn't move)
  const span = W * CONTACT_PAD;
  dish.contact = new THREE.Mesh(new THREE.PlaneGeometry(span, span),
    new THREE.MeshBasicMaterial({ color: 0x000000, map: contactTex, transparent: true, depthWrite: false }));
  dish.contact.rotation.x = -Math.PI / 2;
  dish.contact.position.y = 0.0006 / s;
  dish.contact.renderOrder = 2;
  fit.add(dish.contact);

  // label points: menu.json stores them in bowl widths, origin = bowl centre on the table
  for (const ing of d.ingredients) {
    if (Array.isArray(ing.at)) dish.labelPts.push({ name: ing.name, p: new THREE.Vector3(ing.at[0] * W, ing.at[1] * W, ing.at[2] * W) });
  }
  // 8 corners of the bowl's box, to find where it is on screen
  const hx = size.x / 2, hz = size.z / 2;
  for (const x of [-hx, hx]) for (const y of [0, size.y]) for (const z of [-hz, hz]) dish.corners.push(new THREE.Vector3(x, y, z));

  dish.holder = new THREE.Group();
  dish.holder.rotation.x = Math.PI / 2; // model up = out of the paper, front faces the page's bottom edge
  dish.holder.add(fit);
  dish.holder.visible = false;
  dish.fit = fit;
  anchor.add(dish.holder);
}

function initBowlLights() {
  // Lights fixed to the table (= the marker), so they stay put as you walk around.
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  bowlLights = new THREE.Group();
  bowlLights.visible = false;
  const el = THREE.MathUtils.degToRad(MAIN_LIGHT.elevationDeg);
  const az = THREE.MathUtils.degToRad(MAIN_LIGHT.azimuthDeg);
  // marker axes: +X = right, +Y = top of the page, +Z = up out of the table
  const dir = new THREE.Vector3(Math.sin(az) * Math.cos(el), Math.cos(az) * Math.cos(el), Math.sin(el));
  bowlSun = new THREE.DirectionalLight(0xffffff, 2.0);
  bowlSun.position.copy(dir).multiplyScalar(0.6);
  bowlSun.target.position.set(0, 0, 0.04);
  bowlSun.castShadow = true;
  bowlSun.shadow.mapSize.set(1024, 1024);
  Object.assign(bowlSun.shadow.camera, { left: -0.25, right: 0.25, top: 0.25, bottom: -0.25, near: 0.05, far: 1.5 });
  bowlSun.shadow.camera.updateProjectionMatrix();
  bowlSun.shadow.bias = -0.0005;
  bowlSun.shadow.normalBias = 0.0015;
  bowlSun.shadow.radius = 5;
  bowlLights.add(bowlSun, bowlSun.target);
  // invisible table top that only shows the bowl's shadow
  bowlShadowCatcher = new THREE.Mesh(new THREE.PlaneGeometry(0.6, 0.6), new THREE.ShadowMaterial({ opacity: 0.35, depthWrite: false }));
  bowlShadowCatcher.position.z = 0.0003;
  bowlShadowCatcher.receiveShadow = true;
  bowlShadowCatcher.renderOrder = 1;
  bowlLights.add(bowlShadowCatcher);
  anchor.add(bowlLights);
  // soft fill light; its "sky" side is kept pointing up from the table in applyRoomLight()
  bowlHemi = new THREE.HemisphereLight(0xffffff, 0x666666, 1.0);
  bowlHemi.visible = false;
  scene.add(bowlHemi);

  pmrem = new THREE.PMREMGenerator(renderer);
  pmrem.compileEquirectangularShader();
}

// ----- carousel -----
function showDish(index, dir) {
  if (dishAnim) finishDishAnim();
  if (dir === 0 || index === dishIndex) { dishIndex = index; }
  else { dishAnim = { from: dishIndex, to: index, dir, t: 0 }; dishIndex = index; }
  updateDishInfo(true);
}
function changeDish(step) {
  if (!dishes.length) return;
  const n = dishes.length;
  showDish((dishIndex + step + n) % n, step);
}
function finishDishAnim() { dishAnim = null; }

// Per frame: slide/fade the dishes and set their opacity (trackOpacity = marker fade).
function updateDishes(dt, trackOpacity) {
  let e = 1;
  if (dishAnim) {
    dishAnim.t += dt / DISH_ANIM_S;
    if (dishAnim.t >= 1) finishDishAnim();
    else e = dishAnim.t * dishAnim.t * (3 - 2 * dishAnim.t); // smoothstep
  }
  dishes.forEach((dish, i) => {
    dish.fade = 0; dish.offset = 0;
    if (dishAnim && i === dishAnim.from) { dish.fade = 1 - e; dish.offset = -dishAnim.dir * DISH_SLIDE_M * e; }
    else if (i === dishIndex) { dish.fade = e; dish.offset = dishAnim ? dishAnim.dir * DISH_SLIDE_M * (1 - e) : 0; }
    if (!dish.holder) return;
    const a = dish.fade * trackOpacity;
    dish.holder.visible = activeModel === 'bowl' && a > 0.01;
    dish.holder.position.x = dish.offset;
    for (const m of dish.materials) {
      m.opacity = a;
      const wantTransparent = a < 0.999;
      if (m.transparent !== wantTransparent) { m.transparent = wantTransparent; m.needsUpdate = true; }
    }
    dish.contact.material.opacity = 0.8 * a;
  });
}

// ----- menu UI: dish name + price, dots, Ingredients button, swipes -----
const menuUi = $('menuUi'), ingBtn = $('ingBtn');
let labelsOn = false, menuUiShown = false;

function formatPrice(p) {
  const cur = menu.currency || 'CAD';
  try { return new Intl.NumberFormat('en-CA', { style: 'currency', currency: cur }).format(p) + ' ' + cur; }
  catch { return '$' + Number(p).toFixed(2) + ' ' + cur; }
}

function buildMenuUi() {
  const dots = $('dishDots');
  dots.innerHTML = '';
  dishes.forEach((dish, i) => {
    const s = document.createElement('span');
    s.className = 'dot';
    s.title = dish.data.name;
    dots.appendChild(s);
  });
}

function updateDishInfo(animate = false) {
  if (!dishes.length) return;
  const dish = dishes[dishIndex];
  $('dishName').textContent = dish.data.name;
  $('dishPrice').textContent = formatPrice(dish.data.price) +
    (dish.error ? ' - could not load' : dish.holder ? '' : ' - loading…');
  [...$('dishDots').children].forEach((el, i) => el.classList.toggle('on', i === dishIndex));
  if (animate) {
    const info = $('dishInfo');
    info.classList.remove('swap');
    void info.offsetWidth; // restart the CSS animation
    info.classList.add('swap');
  }
}

ingBtn.addEventListener('click', () => {
  labelsOn = !labelsOn;
  ingBtn.setAttribute('aria-pressed', String(labelsOn));
});

// Swipes: sideways = change dish. touch-action: pan-y (css) leaves vertical
// scrolling to Safari, which then cancels the pointer, so scrolls never count.
let swipe = null;
window.addEventListener('pointerdown', (e) => {
  swipe = null;
  if (!menuUiShown || !e.isPrimary || e.target.closest('button')) return;
  swipe = { x: e.clientX, y: e.clientY, id: e.pointerId };
}, { passive: true });
window.addEventListener('pointerup', (e) => {
  if (!swipe || e.pointerId !== swipe.id) return;
  const dx = e.clientX - swipe.x, dy = e.clientY - swipe.y;
  swipe = null;
  if (Math.abs(dx) > 40 && Math.abs(dx) > 1.5 * Math.abs(dy)) changeDish(dx < 0 ? 1 : -1);
}, { passive: true });
window.addEventListener('pointercancel', () => { swipe = null; }, { passive: true });
window.addEventListener('keydown', (e) => { // arrow keys, for testing on a computer
  if (!menuUiShown) return;
  if (e.key === 'ArrowLeft') changeDish(-1);
  if (e.key === 'ArrowRight') changeDish(1);
});

// ----- dental quiz -----
const quiz = { state: 'idle', order: [], i: 0, score: 0, target: null, lockUntil: 0, mirror: true, speak: QUIZ_SPEAK, shown: false };
const quizUi = $('quizUi'), quizQ = $('quizQ'), quizInfo = $('quizInfo'), quizBtns = $('quizBtns'), mirrorWrap = $('mirrorWrap'), quizDone = $('quizDone');
const isUpper = (n) => n[0] === '1' || n[0] === '2';
const toothWords = (n) => `${isUpper(n) ? 'upper' : 'lower'} ${(n[0] === '1' || n[0] === '4') ? 'right' : 'left'}`;

function startQuiz() {
  if (!patient || !patient.ready) { quiz.state = 'idle'; return; }
  const all = patient.toothNames.slice();
  for (let i = all.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [all[i], all[j]] = [all[j], all[i]]; }
  quiz.order = all.slice(0, QUIZ_LENGTH);
  quiz.i = 0; quiz.score = 0; quiz.state = 'asking';
  quizDone.classList.remove('show');
  ask();
}
function ask() {
  quiz.target = quiz.order[quiz.i];
  patient.clearFlashes();
  quizQ.innerHTML = `Tap tooth <b>${quiz.target}</b>`;
  quizInfo.textContent = `Question ${quiz.i + 1} of ${quiz.order.length} · Score ${quiz.score}` + (isUpper(quiz.target) ? ' · Upper tooth: use the mirror' : '');
  say(`Tap tooth ${quiz.target[0]} ${quiz.target[1]}`);
}
function say(text) {
  if (!quiz.speak || !('speechSynthesis' in window)) return;
  try { speechSynthesis.cancel(); const u = new SpeechSynthesisUtterance(text); u.rate = 0.95; speechSynthesis.speak(u); } catch { /* no voice */ }
}
function answer(hit) {
  const now = performance.now();
  if (quiz.state !== 'asking' || now < quiz.lockUntil) return;
  if (!hit || !hit.tooth) { quizInfo.textContent = 'Tap right on a tooth'; return; }
  const right = hit.tooth === quiz.target;
  quiz.lockUntil = now + (right ? 1200 : 2400);
  if (right) {
    quiz.score++;
    patient.flash(hit.mesh, 0x16e05a, 1200);
    flashPanel('right', 1200);
    quizQ.innerHTML = `✓ Correct — tooth <b>${quiz.target}</b>`;
    say('Correct');
  } else {
    patient.flash(hit.mesh, 0xff1a1a, 2400);
    patient.flash(patient.tooth(quiz.target), 0x16e05a, 2400);
    flashPanel('wrong', 2400);
    quizQ.innerHTML = `✗ That was <b>${hit.tooth}</b>. Tooth <b>${quiz.target}</b> is in green (${toothWords(quiz.target)})`;
    say(`That was ${hit.tooth[0]} ${hit.tooth[1]}`);
  }
  setTimeout(() => {
    quiz.i++;
    if (quiz.i >= quiz.order.length) finishQuiz(); else ask();
  }, right ? 1200 : 2400);
}
function flashPanel(kind, ms) {
  quizUi.classList.remove('right', 'wrong');
  void quizUi.offsetWidth;
  quizUi.classList.add(kind);
  clearTimeout(flashPanel.t);
  flashPanel.t = setTimeout(() => quizUi.classList.remove(kind), ms);
}
function finishQuiz() {
  quiz.state = 'done';
  patient.clearFlashes();
  $('quizScore').textContent = `${quiz.score} / ${quiz.order.length}`;
  quizDone.classList.add('show');
  say(`You scored ${quiz.score} out of ${quiz.order.length}`);
}
$('againBtn').addEventListener('click', () => startQuiz());
$('mirrorBtn').addEventListener('click', () => {
  quiz.mirror = !quiz.mirror;
  $('mirrorBtn').setAttribute('aria-pressed', String(quiz.mirror));
});
$('voiceBtn').addEventListener('click', () => {
  quiz.speak = !quiz.speak;
  $('voiceBtn').setAttribute('aria-pressed', String(quiz.speak));
  $('voiceBtn').textContent = quiz.speak ? '🔊' : '🔇';
  if (!quiz.speak && 'speechSynthesis' in window) speechSynthesis.cancel();
});
// taps: on the mirror (mirror-reversed picture) or on the head itself
window.addEventListener('pointerup', (e) => {
  if (activeModel !== 'patient' || !arRunning || !patient || !patient.ready || !e.isPrimary) return;
  if (e.target.closest('button') || e.target.closest('#quizDone')) return;
  const mr = $('mirror').getBoundingClientRect();
  if (quiz.mirror && e.clientX >= mr.left && e.clientX <= mr.right && e.clientY >= mr.top && e.clientY <= mr.bottom) {
    const ndc = { x: -(((e.clientX - mr.left) / mr.width) * 2 - 1), y: -(((e.clientY - mr.top) / mr.height) * 2 - 1) };
    return answer(patient.pick(ndc, patient.mirrorCamera, true));
  }
  if (performance.now() - lastSeen > LOST_AFTER_MS) return;
  const r = glCanvas.getBoundingClientRect();
  const ndc = { x: ((e.clientX - r.left) / r.width) * 2 - 1, y: -(((e.clientY - r.top) / r.height) * 2 - 1) };
  answer(patient.pick(ndc, camera3d, false));
});
function updateQuizUi(tracking) {
  const show = activeModel === 'patient' && arRunning;
  if (show !== quiz.shown) {
    quiz.shown = show;
    quizUi.classList.toggle('show', show);
    quizBtns.classList.toggle('show', show);
    if (!show) { quizDone.classList.remove('show'); mirrorWrap.classList.remove('show'); }
  }
  if (show && quiz.state === 'idle' && patient.ready) startQuiz();
  if (show && quiz.state === 'idle' && !patient.ready) quizQ.textContent = patient.error ? 'The patient model failed to load' : 'Loading the patient…';
  mirrorWrap.classList.toggle('show', show && quiz.mirror && tracking);
}

// ----- heart Table / Wall button -----
const mountUi = $('mountUi');
let mountUiShown = false;
function loadHeartMount() {
  try { const m = localStorage.getItem('heartMount'); if (m === 'table' || m === 'wall') return m; } catch { /* private mode */ }
  return HEART_DEFAULT_MOUNT;
}
function showHeartMount() {
  for (const b of mountUi.querySelectorAll('button')) b.setAttribute('aria-pressed', String(b.dataset.mount === heart.mount));
}
mountUi.addEventListener('click', (e) => {
  const b = e.target.closest('button[data-mount]');
  if (!b || !heart) return;
  heart.setMount(b.dataset.mount);
  try { localStorage.setItem('heartMount', heart.mount); } catch { /* private mode */ }
  showHeartMount();
});
function updateMountUi() {
  const show = activeModel === 'heart' && arRunning;
  if (show !== mountUiShown) { mountUiShown = show; mountUi.classList.toggle('show', show); if (show) showHeartMount(); }
}

function updateMenuUi(tracking) {
  const show = activeModel === 'bowl' && tracking && dishes.length > 0;
  if (show !== menuUiShown) { menuUiShown = show; menuUi.classList.toggle('show', show); }
}

// ----- ingredient labels (medical-diagram style) -----
// Names sit in two columns beside the bowl, with thin lines to the 3D points.
const labelLayer = $('labels'), labelSvg = $('labelLines');
const SVG_NS = 'http://www.w3.org/2000/svg';
let labelItems = [], labelDish = -1, labelsShown = false;
const tmpV = new THREE.Vector3();

function buildLabels(dish) {
  labelLayer.querySelectorAll('.label').forEach((el) => el.remove());
  labelSvg.innerHTML = '';
  labelItems = dish.labelPts.map((lp) => {
    const el = document.createElement('div');
    el.className = 'label';
    el.textContent = lp.name;
    labelLayer.appendChild(el);
    const mk = (tag, cls) => { const n = document.createElementNS(SVG_NS, tag); n.setAttribute('class', cls); labelSvg.appendChild(n); return n; };
    const shadow = mk('line', 'ln-shadow'), line = mk('line', 'ln'), dot = mk('circle', 'pt');
    dot.setAttribute('r', '3');
    return { lp, el, shadow, line, dot, w: 0, h: 0, y: null };
  });
  for (const it of labelItems) { it.w = it.el.offsetWidth; it.h = it.el.offsetHeight; }
  labelDish = dishes.indexOf(dish);
}

function updateLabels(tracking) {
  const dish = dishes[dishIndex];
  const show = labelsOn && menuUiShown && tracking && !dishAnim && dish && dish.holder && dish.labelPts.length > 0;
  if (show !== labelsShown) { labelsShown = show; labelLayer.classList.toggle('show', show); }
  if (!show) { labelItems.forEach((it) => { it.y = null; }); return; }
  if (labelDish !== dishIndex) buildLabels(dish);

  const W = viewW, H = viewH;
  const toScreen = (v) => {
    tmpV.copy(v).applyMatrix4(dish.fit.matrixWorld).project(camera3d);
    return { x: (tmpV.x + 1) / 2 * W, y: (1 - tmpV.y) / 2 * H, behind: tmpV.z > 1 };
  };
  // where the bowl is on screen
  let minX = Infinity, maxX = -Infinity;
  for (const c of dish.corners) { const s = toScreen(c); minX = Math.min(minX, s.x); maxX = Math.max(maxX, s.x); }
  const midX = (minX + maxX) / 2;
  const pts = labelItems.map((it) => ({ it, ...toScreen(it.lp.p) }));

  const margin = 8, gap = 6;
  const top = margin + (parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--sat')) || 0) + 4;
  const bottom = Math.min(H, menuUi.getBoundingClientRect().top) - margin;
  for (const side of [-1, 1]) {
    const col = pts.filter((p) => (p.x < midX ? -1 : 1) === side).sort((a, b) => a.y - b.y);
    if (!col.length) continue;
    // column x: beside the bowl, but always inside the screen
    const xs = col.map((p) => {
      const x = side < 0 ? minX - 18 - p.it.w : maxX + 18;
      return Math.max(margin, Math.min(W - margin - p.it.w, x));
    });
    // stack without overlap, inside [top, bottom]
    const ys = col.map((p) => p.y - p.it.h / 2);
    const want = ys.slice();
    const stack = () => {
      for (let i = 1; i < ys.length; i++) ys[i] = Math.max(ys[i], ys[i - 1] + col[i - 1].it.h + gap);
      const last = ys.length - 1;
      ys[last] = Math.min(ys[last], bottom - col[last].it.h);
      for (let i = last - 1; i >= 0; i--) ys[i] = Math.min(ys[i], ys[i + 1] - col[i].it.h - gap);
      ys[0] = Math.max(ys[0], top);
      for (let i = 1; i < ys.length; i++) ys[i] = Math.max(ys[i], ys[i - 1] + col[i - 1].it.h + gap);
    };
    stack();
    // if the bowl is wide on screen a label can land on top of an ingredient
    // point: hop just above or below it, then re-stack
    for (let iter = 0; iter < 4; iter++) {
      let moved = false;
      col.forEach((p, i) => {
        const h = p.it.h, x = xs[i], w = p.it.w;
        for (const q of pts) {
          if (q.x < x - 6 || q.x > x + w + 6 || q.y < ys[i] - 6 || q.y > ys[i] + h + 6) continue;
          const up = q.y - h - 8, down = q.y + 8;
          ys[i] = Math.abs(up - want[i]) <= Math.abs(down - want[i]) ? up : down;
          moved = true;
        }
      });
      if (!moved) break;
      stack();
    }

    col.forEach((p, i) => {
      const it = p.it;
      it.y = it.y === null ? ys[i] : it.y + (ys[i] - it.y) * 0.35; // ease, so labels don't jitter
      const x = xs[i];
      it.el.style.transform = `translate(${x.toFixed(1)}px, ${it.y.toFixed(1)}px)`;
      const lx = side < 0 ? x + it.w : x, ly = it.y + it.h / 2;
      for (const ln of [it.shadow, it.line]) {
        ln.setAttribute('x1', lx.toFixed(1)); ln.setAttribute('y1', ly.toFixed(1));
        ln.setAttribute('x2', p.x.toFixed(1)); ln.setAttribute('y2', p.y.toFixed(1));
      }
      it.dot.setAttribute('cx', p.x.toFixed(1)); it.dot.setAttribute('cy', p.y.toFixed(1));
      const vis = p.behind ? 'hidden' : 'visible';
      it.el.style.visibility = vis; it.line.style.visibility = it.shadow.style.visibility = it.dot.style.visibility = vis;
    });
  }
}

// Contact shadow: darken the table where the bowl is close to it. Baked on the
// CPU from the vertices into a small texture, then blurred.
const CONTACT_PAD = 1.6; // texture covers this many bowl-widths
function bakeContactShadow(model, box) {
  const N = 128;
  const size = box.getSize(new THREE.Vector3());
  const span = Math.max(size.x, size.z) * CONTACT_PAD;
  const cx = (box.min.x + box.max.x) / 2, cz = (box.min.z + box.max.z) / 2, H = size.y;
  const near = new Float32Array(N * N), wide = new Float32Array(N * N);
  const v = new THREE.Vector3();
  model.traverse((o) => {
    if (!o.isMesh) return;
    const pos = o.geometry.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      v.fromBufferAttribute(pos, i).applyMatrix4(o.matrixWorld);
      const h = (v.y - box.min.y) / H; // 0 = touching the table, 1 = top
      if (h > 0.5) continue;
      const gx = Math.floor(((v.x - cx) / span + 0.5) * N);
      const gy = Math.floor((0.5 - (v.z - cz) / span) * N); // texture rows run towards -Z on the plane
      if (gx < 0 || gy < 0 || gx >= N || gy >= N) continue;
      const k = gy * N + gx;
      if (h < 0.06) near[k] = Math.max(near[k], 1 - h / 0.06);
      wide[k] = Math.max(wide[k], 1 - h / 0.5);
    }
  });
  boxBlur(near, N, 2, 2);
  boxBlur(wide, N, 6, 3);
  const data = new Uint8Array(N * N * 4);
  for (let k = 0; k < N * N; k++) data[k * 4 + 3] = Math.min(1, 1.6 * near[k] + 0.9 * wide[k]) * 255;
  const tex = new THREE.DataTexture(data, N, N);
  tex.magFilter = tex.minFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  return tex;
}
function boxBlur(a, N, r, passes) {
  const tmp = new Float32Array(N * N);
  for (let p = 0; p < passes; p++) {
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      let s = 0;
      for (let d = -r; d <= r; d++) s += a[y * N + Math.min(N - 1, Math.max(0, x + d))];
      tmp[y * N + x] = s / (2 * r + 1);
    }
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      let s = 0;
      for (let d = -r; d <= r; d++) s += tmp[Math.min(N - 1, Math.max(0, y + d)) * N + x];
      a[y * N + x] = s / (2 * r + 1);
    }
  }
}

function setActiveModel(kind) {
  activeModel = kind;
  const bowl = kind === 'bowl', monster = kind === 'monster';
  monsterHolder.visible = shadowBlob.visible = monsterLights.visible = monster;
  if (portal) portal.group.visible = kind === 'portal';
  if (heart) heart.group.visible = kind === 'heart';
  if (patient) patient.group.visible = kind === 'patient';
  if (kind === 'patient' && quiz.state === 'idle') startQuiz();
  if (bowlLights) bowlLights.visible = bowlHemi.visible = bowl;
  if (!bowl) for (const d of dishes) if (d.holder) d.holder.visible = false;
  $('credit').textContent = bowl ? 'Dishes: generated with TRELLIS.2 (MIT)'
    : monster ? 'Monster: \u201cBlue Demon\u201d by Quaternius (CC0)'
    : kind === 'heart' ? 'Heart: \u201cHuman Heart 3d Model\u201d via NIH 3D (CC0)'
    : kind === 'patient' ? 'Patient model: made with GPT-6 Astra (draft, not yet checked by dental faculty)' : '';
}

// ---------- room light estimate (from the camera picture) ----------
// Measured on the small detection frame: average brightness, average colour and
// contrast. iPhone auto-exposure keeps pictures mid-grey, so "brightness" here
// means "how bright the picture is", which is exactly what the bowl must match.
const SRGB_TO_LINEAR = new Float32Array(256).map((_, i) => {
  const c = i / 255;
  return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
});
const room = { lum: 0.18, r: 1, g: 1, b: 1, contrast: 0.6, ready: false };

function measureRoomLight(d, w, h) {
  let sr = 0, sg = 0, sb = 0, sl = 0, sl2 = 0, n = 0;
  for (let y = 4; y < h; y += 8) {
    for (let x = 4; x < w; x += 8) {
      const i = (y * w + x) * 4;
      const r = SRGB_TO_LINEAR[d[i]], g = SRGB_TO_LINEAR[d[i + 1]], b = SRGB_TO_LINEAR[d[i + 2]];
      const L = 0.2126 * r + 0.7152 * g + 0.0722 * b;
      sr += r; sg += g; sb += b; sl += L; sl2 += L * L; n++;
    }
  }
  if (!n) return;
  const L = sl / n;
  const std = Math.sqrt(Math.max(0, sl2 / n - L * L));
  const Ls = Math.max(1e-4, L);
  const k = room.ready ? 0.08 : 1; // smooth over ~half a second
  room.lum += (L - room.lum) * k;
  room.r += (sr / n / Ls - room.r) * k;
  room.g += (sg / n / Ls - room.g) * k;
  room.b += (sb / n / Ls - room.b) * k;
  room.contrast += (std / Ls - room.contrast) * k;
  room.ready = true;
}

const tmpTint = new THREE.Color(), WHITE = new THREE.Color(1, 1, 1), tmpUp = new THREE.Vector3();
function applyRoomLight(opacity) {
  const exposure = THREE.MathUtils.clamp(room.lum / 0.18, 0.25, 2.5); // 1 = typical indoor picture
  // colour of the room, softened (walls and table colour the picture too)
  tmpTint.setRGB(room.r, room.g, room.b);
  const mx = Math.max(tmpTint.r, tmpTint.g, tmpTint.b, 1e-4);
  tmpTint.multiplyScalar(1 / mx);
  tmpTint.lerp(WHITE, 0.4);
  // contrast: flat/soft light -> weaker sun, lighter shadow; harsh lamp -> stronger
  const direct = THREE.MathUtils.clamp((room.contrast - 0.3) / 0.9, 0, 1);
  bowlSun.color.copy(tmpTint);
  bowlSun.intensity = exposure * (0.9 + 1.8 * direct);
  bowlHemi.color.copy(tmpTint);
  bowlHemi.groundColor.copy(tmpTint).multiplyScalar(0.45);
  bowlHemi.intensity = exposure * (envReady ? 0.45 : 1.4);
  bowlHemi.position.set(0, 0, 1).applyQuaternion(anchor.quaternion); // "sky" = up from the table
  bowlShadowCatcher.material.opacity = (0.18 + 0.32 * direct) * opacity;
}

// ---------- rough reflections from the camera picture ----------
// About once a second, the camera picture becomes a small panorama (picture +
// mirrored copy so it wraps without a seam), which three.js pre-blurs into a
// reflection/ambient map for the bowl's PBR materials.
const ENV_EVERY_MS = 1000;
const envCanvas = document.createElement('canvas');
envCanvas.width = 256; envCanvas.height = 128;
const envCtx = envCanvas.getContext('2d');
const envTex = new THREE.CanvasTexture(envCanvas);
envTex.colorSpace = THREE.SRGBColorSpace;
envTex.mapping = THREE.EquirectangularReflectionMapping;
let envRT = null, envReady = false, lastEnvMs = -Infinity;

function updateEnvFromCamera(now) {
  if (now - lastEnvMs < ENV_EVERY_MS || video.readyState < 2 || !video.videoWidth) return;
  lastEnvMs = now;
  envCtx.drawImage(video, 0, 0, 128, 128);
  envCtx.save();
  envCtx.translate(256, 0); envCtx.scale(-1, 1);
  envCtx.drawImage(video, 0, 0, 128, 128);
  envCtx.restore();
  envTex.needsUpdate = true;
  const rt = pmrem.fromEquirectangular(envTex);
  for (const m of dishes.flatMap((d) => d.materials)) {
    if (!m.envMap) m.needsUpdate = true;
    m.envMap = rt.texture;
    m.envMapIntensity = 1.0;
  }
  if (envRT) envRT.dispose();
  envRT = rt;
  envReady = true;
}

// Size and position the monster (and its soft shadow) for a marker of `size` metres.
function placeMonster(size) {
  const s = (MONSTER_HEIGHT_IN_MARKER_WIDTHS * size) / modelHeight;
  monsterHolder.scale.setScalar(s);
  if (MARKER_MOUNT === 'table') {
    monsterHolder.position.set(0, 0, 0);
    shadowBlob.rotation.set(0, 0, 0);
    shadowBlob.position.set(0, 0, 0.0005);
    shadowBlob.scale.set(size * 0.9, size * 0.9, 1);
  } else {
    // Wall: feet at the bottom edge of the black square, back just off the wall.
    const feetY = WALL_FEET_AT * size;
    monsterHolder.position.set(0, feetY, modelBackZ * s + 0.002);
    // Shadow on an invisible "floor" under the feet, sticking out of the wall.
    shadowBlob.rotation.set(-Math.PI / 2, 0, 0);
    shadowBlob.position.set(0, feetY + 0.0005, modelBackZ * s);
    shadowBlob.scale.set(size * 1.0, modelDepth * s * 0.9, 1);
  }
}

function setMonsterOpacity(a) {
  for (const m of mainMaterials) {
    const isShadow = m === shadowBlob.material;
    m.opacity = a;
    if (!isShadow) {
      const wantTransparent = a < 0.999;
      if (m.transparent !== wantTransparent) { m.transparent = wantTransparent; m.needsUpdate = true; }
    }
  }
}

// ---------- layout: match the 3D camera to the full-screen video ----------
let viewW = 0, viewH = 0;
function resize() {
  const r = $('stage').getBoundingClientRect();
  if (r.width === viewW && r.height === viewH) return;
  viewW = r.width; viewH = r.height;
  renderer.setSize(viewW, viewH, false);
}

function videoFocalPx() {
  const vw = video.videoWidth, vh = video.videoHeight;
  return (Math.max(vw, vh) / 2) / Math.tan(THREE.MathUtils.degToRad(CAMERA_LONG_SIDE_FOV_DEG) / 2);
}

function updateCameraProjection() {
  const vw = video.videoWidth, vh = video.videoHeight;
  if (!vw || !vh || !viewW) return;
  const s = Math.max(viewW / vw, viewH / vh); // object-fit: cover
  const fScreen = videoFocalPx() * s;          // focal length in CSS px on screen
  camera3d.aspect = viewW / viewH;
  camera3d.fov = THREE.MathUtils.radToDeg(2 * Math.atan(viewH / 2 / fScreen));
  camera3d.updateProjectionMatrix();
}

// ---------- detection loop (Web Worker) ----------
const detectCanvas = document.createElement('canvas');
const detectCtx = detectCanvas.getContext('2d', { willReadFrequently: true });
let worker, workerBusy = false, spareBuffer = null, lastVideoTime = -1;
const stats = { detMs: 0, detCount: 0, detFps: 0, renderFps: 0, frames: 0, statT: performance.now() };

function initWorker() {
  return new Promise((resolve, reject) => {
    worker = new Worker('js/detect-worker.js');
    worker.onerror = (e) => reject(e);
    worker.onmessage = (e) => {
      if (e.data.type === 'ready') { worker.onmessage = onWorkerMessage; resolve(); }
    };
    worker.postMessage({ type: 'init', markers: MARKERS });
  });
}

function sendFrame() {
  if (workerBusy || video.readyState < 2 || !video.videoWidth) return;
  if (video.currentTime === lastVideoTime) return; // no new camera frame yet
  lastVideoTime = video.currentTime;
  const w = DETECT_WIDTH, h = Math.round(DETECT_WIDTH * video.videoHeight / video.videoWidth);
  if (detectCanvas.width !== w || detectCanvas.height !== h) { detectCanvas.width = w; detectCanvas.height = h; spareBuffer = null; }
  detectCtx.drawImage(video, 0, 0, w, h);
  const img = detectCtx.getImageData(0, 0, w, h);
  measureRoomLight(img.data, w, h);
  let buf = spareBuffer && spareBuffer.byteLength === img.data.byteLength ? new Uint8ClampedArray(spareBuffer) : null;
  if (buf) buf.set(img.data); else buf = img.data;
  workerBusy = true;
  worker.postMessage({ type: 'frame', width: w, height: h, buffer: buf.buffer, frameTime: performance.now() }, [buf.buffer]);
}

// ---------- tracking state ----------
const posFilter = new OneEuroVec(3, POS_FILTER.minCutoff, POS_FILTER.beta, POS_FILTER.dCutoff);
const rotFilter = new OneEuroVec(4, ROT_FILTER.minCutoff, ROT_FILTER.beta, ROT_FILTER.dCutoff);
let lastSeen = -Infinity, currentId = null, prevR = null, lastQ = null, everSeen = false;
const track = { id: null, name: '', sizeMm: 0, distCm: 0, rms: 0, hamming: 0 };
const tmpM = new THREE.Matrix4(), tmpQ = new THREE.Quaternion(), tmpP = new THREE.Vector3(), tmpS = new THREE.Vector3();

function onWorkerMessage(e) {
  const msg = e.data;
  if (msg.type !== 'result') return;
  workerBusy = false;
  spareBuffer = msg.buffer;
  stats.detMs = msg.ms; stats.detCount++;
  if (!msg.markers.length) return;

  // Prefer the marker we're already tracking, otherwise the biggest one on screen.
  const perim = (c) => c.reduce((s, p, i) => s + Math.hypot(c[(i + 1) % 4].x - p.x, c[(i + 1) % 4].y - p.y), 0);
  let m = msg.markers.find((k) => k.id === currentId);
  if (!m) m = msg.markers.slice().sort((a, b) => perim(b.corners) - perim(a.corners))[0];

  const kScale = DETECT_WIDTH / video.videoWidth;
  const f = videoFocalPx() * kScale;
  const K = { fx: f, fy: f, cx: detectCanvas.width / 2, cy: detectCanvas.height / 2 };
  const size = m.sizeMm / 1000; // metres
  const pose = estimatePose(m.corners, size, K, m.id === currentId ? prevR : null);
  if (!pose) return;

  const now = performance.now();
  const wasLost = now - lastSeen > LOST_AFTER_MS;
  if (m.id !== currentId || wasLost) { posFilter.reset(); rotFilter.reset(); lastQ = null; }
  currentId = m.id;
  prevR = pose.R;
  lastSeen = now;
  everSeen = true;

  // OpenCV camera (y down, z forward) -> three.js camera (y up, z backward)
  const R = pose.R, t = pose.t;
  tmpM.set(
    R[0], R[1], R[2], t[0],
    -R[3], -R[4], -R[5], -t[1],
    -R[6], -R[7], -R[8], -t[2],
    0, 0, 0, 1);
  tmpM.decompose(tmpP, tmpQ, tmpS);
  if (lastQ && lastQ.dot(tmpQ) < 0) tmpQ.set(-tmpQ.x, -tmpQ.y, -tmpQ.z, -tmpQ.w); // same hemisphere

  const ts = msg.frameTime / 1000;
  const p = posFilter.filter([tmpP.x / size, tmpP.y / size, tmpP.z / size], ts);
  const q = rotFilter.filter([tmpQ.x, tmpQ.y, tmpQ.z, tmpQ.w], ts);
  anchor.position.set(p[0] * size, p[1] * size, p[2] * size);
  anchor.quaternion.set(q[0], q[1], q[2], q[3]).normalize();
  lastQ = anchor.quaternion.clone();

  if (m.id === BOWL_MARKER_ID) {
    if (activeModel !== 'bowl') setActiveModel('bowl');
  } else if (m.id === PORTAL_MARKER_ID) {
    if (activeModel !== 'portal') setActiveModel('portal');
  } else if (m.id === HEART_MARKER_ID) {
    if (activeModel !== 'heart') setActiveModel('heart');
  } else if (m.id === PATIENT_MARKER_ID) {
    if (activeModel !== 'patient') setActiveModel('patient');
  } else {
    if (activeModel !== 'monster') setActiveModel('monster');
    placeMonster(size);
  }

  Object.assign(track, { id: m.id, name: m.name, sizeMm: m.sizeMm, distCm: Math.hypot(...t) * 100, rms: pose.rmsPx, hamming: m.hamming });
}

// ---------- render loop ----------
let monsterOpacity = 0, debugOn = false;

function frame() {
  requestAnimationFrame(frame);
  const nowMs = performance.now();
  const dt = Math.min((nowMs - lastFrameMs) / 1000, 0.1);
  lastFrameMs = nowMs;
  resize();
  updateCameraProjection();
  sendFrame();

  const now = performance.now();
  const tracking = now - lastSeen <= LOST_AFTER_MS;
  const target = tracking ? 1 : 0;
  monsterOpacity += Math.sign(target - monsterOpacity) * Math.min(Math.abs(target - monsterOpacity), dt / 0.3);
  anchor.visible = monsterOpacity > 0.01;
  setMonsterOpacity(monsterOpacity);
  if (activeModel === 'bowl' && menu) {
    updateDishes(dt, monsterOpacity);
    if (anchor.visible) {
      updateEnvFromCamera(now);
      applyRoomLight(monsterOpacity);
    }
  }
  if (activeModel === 'portal') portal.update(nowMs / 1000, monsterOpacity, renderer.getPixelRatio());
  if (activeModel === 'heart') heart.update(nowMs / 1000, dt, monsterOpacity);
  if (activeModel === 'patient') patient.update(nowMs / 1000, monsterOpacity);
  mainMixer.update(dt);
  renderer.render(scene, camera3d);
  updateQuizUi(tracking);
  if (activeModel === 'patient' && quiz.mirror && anchor.visible && patient.mirrorCamera) {
    mirrorRenderer.render(scene, patient.mirrorCamera);
  }
  updateMenuUi(tracking);
  updateMountUi();
  if (menu) updateLabels(tracking); // after render, so the bowl's 3D position is current

  // overlay appears after LOST_AFTER_MS without the marker (also before the first sighting)
  const showLost = !tracking && arRunning;
  if (showLost && !lostEl.classList.contains('show')) {
    lostBubble.textContent = activeModel === 'portal' ? 'The portal closed. Look back at the marker!' : 'Look back at the marker!';
  }
  lostEl.classList.toggle('show', showLost);
  if (showLost || parseFloat(getComputedStyle(lostEl).opacity) > 0.01) {
    lostMixer.update(dt);
    lostRenderer.render(lostScene, lostCamera);
  }

  stats.frames++;
  if (now - stats.statT > 500) {
    const s = (now - stats.statT) / 1000;
    stats.renderFps = stats.frames / s; stats.detFps = stats.detCount / s;
    stats.frames = 0; stats.detCount = 0; stats.statT = now;
    if (debugOn) updateDebug(tracking);
  }
}

function updateDebug(tracking) {
  const track0 = video.srcObject && video.srcObject.getVideoTracks()[0];
  debugEl.textContent = [
    `FPS        ${stats.renderFps.toFixed(0)} render / ${stats.detFps.toFixed(0)} detect (${stats.detMs.toFixed(0)} ms)`,
    `Marker     ${tracking ? `ID ${track.id} (${track.name})` : 'not seen'}`,
    `Size       ${tracking ? track.sizeMm + ' mm' : '-'}`,
    `Distance   ${tracking ? track.distCm.toFixed(1) + ' cm' : '-'}`,
    `Fit error  ${tracking ? track.rms.toFixed(2) + ' px, ' + track.hamming + ' bad bits' : '-'}`,
    `Video      ${video.videoWidth}x${video.videoHeight}, detect ${detectCanvas.width}x${detectCanvas.height}`,
    `Focal      ${videoFocalPx().toFixed(0)} px (FOV ${CAMERA_LONG_SIDE_FOV_DEG} deg)`,
    `Camera     ${track0 ? track0.label : '-'}`,
    `Room light ${room.ready ? `bright ${(room.lum / 0.18).toFixed(2)}, contrast ${room.contrast.toFixed(2)}, colour #${tmpTint.setRGB(room.r, room.g, room.b).multiplyScalar(1 / Math.max(room.r, room.g, room.b, 1e-4)).getHexString()}` : '-'}`,
    `Portal     ${portal ? `${portal.starCount} stars, ${PORTAL_DIAMETER_M * 100} cm, ${PORTAL_DEPTH_M} m deep` : '-'}`,
    `Heart      ${!heart ? '-' : heart.error ? 'FAILED: ' + heart.error : heart.ready ? `${heart.triangles} triangles, ${HEART_BPM} bpm, ${heart.mount} mode` : 'loading...'}`,
    `Patient    ${!patient ? '-' : patient.error ? 'FAILED: ' + patient.error : patient.ready ? `${patient.toothNames.length} teeth, ${patient.triangles} triangles` : 'loading...'}`,
    `Menu       ${menuError ? 'FAILED: ' + menuError : !menu ? 'loading...' : `dish ${dishIndex + 1}/${dishes.length}, loaded ${dishes.filter((d) => d.holder).length}/${dishes.length}${envReady ? ', reflections on' : ''}`}`,
  ].join('\n');
}

$('debugHit').addEventListener('click', () => {
  debugOn = !debugOn;
  debugEl.hidden = !debugOn;
  hintEl.classList.remove('show');
  if (debugOn) updateDebug(performance.now() - lastSeen <= LOST_AFTER_MS);
});

// ---------- camera start ----------
let arRunning = false, threeReady = null, menuError = null;

async function startAR(force = false) {
  hideMessage();
  if (!window.isSecureContext) return showMessage('https');
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
    return showMessage(inAppBrowser || isIOS ? 'inapp' : 'generic', 'This browser does not support camera access.');
  }
  if (inAppBrowser && !force) return showMessage('inapp');
  $('startBtn').disabled = true;
  $('startBtn').textContent = 'Starting camera…';
  let stream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({
      audio: false,
      video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 30 } },
    });
  } catch (err) {
    resetStartButton();
    const n = err && err.name;
    if (n === 'NotAllowedError' || n === 'SecurityError' || n === 'PermissionDeniedError') {
      return showMessage(inAppBrowser ? 'inapp' : 'denied');
    }
    if (n === 'NotFoundError' || n === 'DevicesNotFoundError' || n === 'OverconstrainedError') return showMessage('nocamera');
    if (n === 'NotReadableError' || n === 'TrackStartError' || n === 'AbortError') return showMessage('busy');
    if (n === 'NotSupportedError' || n === 'TypeError') return showMessage(inAppBrowser ? 'inapp' : 'generic', `${n}: ${err.message}`);
    return showMessage('generic', `${n || 'Error'}: ${(err && err.message) || err}`);
  }
  video.srcObject = stream;
  video.setAttribute('playsinline', ''); video.setAttribute('muted', ''); video.muted = true;
  try { await video.play(); } catch (e) { /* autoplay muted should be fine; keep going */ }
  stream.getVideoTracks()[0].addEventListener('ended', () => { if (document.visibilityState === 'visible') restartCamera(); });

  try { await threeReady; } catch (e) { return showMessage('generic', 'Could not load the monster: ' + (e.message || e)); }
  $('start').hidden = true;
  if (!arRunning) {
    arRunning = true;
    lastSeen = -Infinity;
    hintEl.classList.add('show');
    setTimeout(() => hintEl.classList.remove('show'), 5000);
    requestAnimationFrame(frame);
  }
}

function resetStartButton() { $('startBtn').disabled = false; $('startBtn').textContent = 'Start AR'; }

async function restartCamera() {
  const old = video.srcObject;
  if (old) old.getTracks().forEach((t) => t.stop());
  video.srcObject = null;
  await startAR(true);
}

// iOS stops the camera when you leave the page; restart it when you come back.
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState !== 'visible' || !arRunning) return;
  const tr = video.srcObject && video.srcObject.getVideoTracks()[0];
  if (!tr || tr.readyState === 'ended') restartCamera();
  else video.play().catch(() => {});
});
window.addEventListener('scroll', () => hintEl.classList.remove('show'), { passive: true });

// ---------- boot ----------
(function boot() {
  if (!window.isSecureContext) return showMessage('https');
  if (!hasWebGL()) return showMessage('webgl');
  if (inAppBrowser) showMessage('inapp');
  threeReady = Promise.all([initThree(), initWorker()]);
  // the food menu loads in the background; the monster doesn't wait for it
  threeReady.then(() => heart.load(new GLTFLoader())).catch((e) => console.error(e));
  threeReady.then(() => patient.load(new GLTFLoader())).catch((e) => console.error(e));
  threeReady.then(() => initMenu()).catch((e) => { menuError = (e && e.message) || String(e); console.error(e); });
  threeReady.then(resetStartButton).catch((e) => showMessage('generic', 'Could not load: ' + (e.message || e)));
  $('startBtn').addEventListener('click', () => startAR());
})();
