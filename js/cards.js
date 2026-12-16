// Dental card quiz: four ArUco cards (A-D) on a table. Each card shows a small
// dental arch with one tooth marked in orange; the question asks which card shows
// a given tooth. You only see an option while the phone points at its card.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { estimatePose } from './pose.js';
import { OneEuroVec } from './oneeuro.js';
import { CARDS } from './cards-config.js';

// ---- settings ----
const MODEL_URL = 'models/patient.glb';
const QUESTIONS = 10;
const ARCH_SCALE = 0.8;            // arch size relative to the model (0.8 = about 7 cm wide, a bit wider than the card's marker)
const ARCH_LIFT_M = 0.012;         // gap between the card and the arch
const DWELL_MS = 1400;             // hold the circle on a card this long to choose it
const AIM_RADIUS = 0.16;           // how close (fraction of screen width) a card must be to the centre to count
const CAMERA_LONG_SIDE_FOV_DEG = 67;
const DETECT_WIDTH = 640;
const LOST_AFTER_MS = 400;
const ORANGE = 0xff9a1a, GREEN = 0x16e05a, RED = 0xff1a1a;

const $ = (id) => document.getElementById(id);
const video = $('video'), glCanvas = $('gl');
const TOOTH = /^[1-4][1-8]$/;
const QUAD = { 1: 'upper right', 2: 'upper left', 3: 'lower left', 4: 'lower right' };
const POS = { 1: 'central incisor', 2: 'lateral incisor', 3: 'canine', 4: 'first premolar', 5: 'second premolar', 6: 'first molar', 7: 'second molar', 8: 'third molar' };
const toothName = (n) => `${QUAD[n[0]]} ${POS[n[1]]}`;

// ---------- three.js ----------
const renderer = new THREE.WebGLRenderer({ canvas: glCanvas, alpha: true, antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(50, 1, 0.01, 20);
scene.add(new THREE.HemisphereLight(0xffffff, 0x665555, 2.0));
const sun = new THREE.DirectionalLight(0xffffff, 2.0); sun.position.set(0.3, 1, 1); scene.add(sun);

const cards = CARDS.map((c) => {
  const anchor = new THREE.Group(); anchor.visible = false; scene.add(anchor);
  return { ...c, anchor, content: null, lastSeen: -Infinity, pos: new OneEuroVec(3, 1.0, 2.0, 1.0), rot: new OneEuroVec(4, 1.0, 3.0, 1.0), lastQ: null, prevR: null, option: null };
});

// arches built from the patient model: { upper: {group, teeth: Map}, lower: ... } (templates to clone)
const arches = {};
let modelReady = false;

async function loadModel() {
  const gltf = await new GLTFLoader().loadAsync(MODEL_URL);
  const root = gltf.scene;
  root.updateMatrixWorld(true);
  const partOf = (o) => { for (let p = o; p; p = p.parent) if (p.userData && p.userData.name) return p.userData.name; return o.name; };
  const parts = {};
  root.traverse((o) => { if (o.isMesh) (parts[partOf(o)] = parts[partOf(o)] || []).push(o); });
  const centre = (names) => {
    const v = new THREE.Vector3(); let n = 0;
    for (const nm of names) for (const m of parts[nm] || []) { v.add(new THREE.Box3().setFromObject(m).getCenter(new THREE.Vector3())); n++; }
    return v.multiplyScalar(1 / Math.max(1, n));
  };
  const teethOf = (q) => Object.keys(parts).filter((k) => TOOTH.test(k) && q.includes(k[0]));
  const upperC = centre(teethOf('12')), lowerC = centre(teethOf('34'));
  for (const [key, quads, gums, incisors] of [['upper', '12', 'upper gums', ['11', '21']], ['lower', '34', 'lower gums', ['31', '41']]]) {
    const names = teethOf(quads);   // teeth only: the gum meshes are bulky and hide the arch shape
    const archC = key === 'upper' ? upperC : lowerC;
    // occlusal surfaces face up on the card, front teeth toward you (the card's bottom edge)
    // occlusal plane: best-fit plane through the tooth centres; its normal points to the other jaw
    const u = planeNormal(teethOf(quads).map((nm) => centre([nm])));
    const toOther = (key === 'upper' ? lowerC.clone().sub(upperC) : upperC.clone().sub(lowerC));
    if (u.dot(toOther) < 0) u.negate();
    const f = centre(incisors).sub(archC); f.addScaledVector(u, -f.dot(u)).normalize();
    const s = new THREE.Vector3().crossVectors(u, f);
    const toCard = new THREE.Matrix4().makeBasis(s, f.clone().negate(), u).invert();
    const g = new THREE.Group();
    const inner = new THREE.Group();
    const teeth = new Map();
    for (const nm of names) {
      const node = new THREE.Group(); node.userData.part = nm;
      for (const m of parts[nm] || []) {
        const c = m.clone(); c.material = m.material.clone();
        c.position.set(0, 0, 0); c.quaternion.identity(); c.scale.set(1, 1, 1);
        c.applyMatrix4(m.matrixWorld.clone().premultiply(new THREE.Matrix4().makeTranslation(-archC.x, -archC.y, -archC.z)));
        node.add(c);
      }
      inner.add(node);
      if (TOOTH.test(nm)) teeth.set(nm, node);
    }
    inner.applyMatrix4(toCard);
    g.add(inner);
    g.scale.setScalar(ARCH_SCALE);
    // rest it just above the card
    g.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(g);
    g.position.z = -box.min.z + ARCH_LIFT_M;
    // patient's right / left labels (the arch keeps its real handedness)
    const rightSide = new THREE.Vector3(-1, 0, 0).applyMatrix4(new THREE.Matrix4().extractRotation(toCard)); // model -X = patient's right
    const half = (box.max.x - box.min.x) / 2 + 0.008;
    g.add(label('R', rightSide.x < 0 ? -half : half, 0, box.max.z + 0.006));
    g.add(label('L', rightSide.x < 0 ? half : -half, 0, box.max.z + 0.006));
    arches[key] = { group: g, teeth };
  }
  modelReady = true;
}

// normal of the best-fit plane through some points (smallest-spread direction)
function planeNormal(pts) {
  const c = new THREE.Vector3(); pts.forEach((p) => c.add(p)); c.multiplyScalar(1 / pts.length);
  const m = [[0, 0, 0], [0, 0, 0], [0, 0, 0]];
  for (const p of pts) { const d = [p.x - c.x, p.y - c.y, p.z - c.z]; for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) m[i][j] += d[i] * d[j]; }
  // inverse power iteration finds the smallest eigenvector
  const inv = new THREE.Matrix3().set(...m[0], ...m[1], ...m[2]);
  inv.elements.forEach((v, i) => { if (i % 4 === 0) inv.elements[i] += 1e-9; });
  inv.invert();
  let v = new THREE.Vector3(0.3, 1, 0.2).normalize();
  for (let k = 0; k < 50; k++) v = v.applyMatrix3(inv).normalize();
  return v;
}

function label(text, x, y, z) {
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const x2 = c.getContext('2d');
  x2.fillStyle = 'rgba(0,0,0,.6)'; x2.beginPath(); x2.arc(32, 32, 30, 0, Math.PI * 2); x2.fill();
  x2.fillStyle = '#fff'; x2.font = 'bold 40px sans-serif'; x2.textAlign = 'center'; x2.textBaseline = 'middle'; x2.fillText(text, 32, 34);
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(c), depthTest: false }));
  sp.scale.setScalar(0.014); sp.position.set(x / ARCH_SCALE, y / ARCH_SCALE, z / ARCH_SCALE); sp.renderOrder = 20;
  return sp;
}

// put a copy of an arch on a card with one tooth marked
function showOption(card, jaw, tooth) {
  if (card.content) card.anchor.remove(card.content.group);
  const g = arches[jaw].group.clone(true);
  const teeth = new Map();
  g.traverse((o) => { if (o.userData.part && TOOTH.test(o.userData.part)) teeth.set(o.userData.part, o); });
  g.traverse((o) => { if (o.isMesh) o.material = o.material.clone(); });
  card.content = { group: g, teeth, tooth };
  card.anchor.add(g);
  paint(teeth.get(tooth), ORANGE);
}
function paint(node, color) {
  if (!node) return;
  node.traverse((m) => {
    if (!m.isMesh) return;
    m.material.color && m.material.color.set(color);
    if (m.material.emissive) { m.material.emissive.set(color); m.material.emissiveIntensity = 0.85; }
  });
}

// ---------- quiz ----------
const quiz = { state: 'idle', order: [], i: 0, score: 0, target: null, answerCard: null, lock: false, speak: true, leaves: 0 };
const allTeeth = () => [...arches.upper.teeth.keys(), ...arches.lower.teeth.keys()];

function startQuiz() {
  const t = allTeeth();
  for (let i = t.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [t[i], t[j]] = [t[j], t[i]]; }
  Object.assign(quiz, { state: 'asking', order: t.slice(0, QUESTIONS), i: 0, score: 0, leaves: 0, lock: false });
  $('done').classList.remove('show');
  ask();
}
function ask() {
  const target = quiz.order[quiz.i];
  const jaw = '12'.includes(target[0]) ? 'upper' : 'lower';
  // distractors from the same jaw: same tooth on the other side, a neighbour, and one more
  const q = target[0], p = +target[1];
  const otherSide = { 1: '2', 2: '1', 3: '4', 4: '3' }[q] + p;
  const neighbour = q + (p === 8 ? 7 : p + (Math.random() < 0.5 && p > 1 ? -1 : 1));
  const pool = [...arches[jaw].teeth.keys()].filter((k) => k !== target && k !== otherSide && k !== neighbour);
  const third = pool[Math.floor(Math.random() * pool.length)];
  const opts = [target, otherSide, neighbour, third];
  for (let i = 3; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [opts[i], opts[j]] = [opts[j], opts[i]]; }
  cards.forEach((c, i) => showOption(c, jaw, opts[i]));
  quiz.target = target;
  quiz.answerCard = cards[opts.indexOf(target)];
  const byName = quiz.i % 2 === 1;   // every other question uses the tooth's name instead of its number
  $('q').innerHTML = byName ? `Which card shows the <b>${toothName(target)}</b>?` : `Which card shows tooth <b>${target}</b>?`;
  $('info').textContent = `Question ${quiz.i + 1} of ${quiz.order.length} · Score ${quiz.score}`;
  say(byName ? `Which card shows the ${toothName(target)}?` : `Which card shows tooth ${target[0]} ${target[1]}?`);
  quiz.lock = false;
}
function choose(card) {
  if (quiz.state !== 'asking' || quiz.lock || !card || !card.content) return;
  quiz.lock = true;
  const right = card === quiz.answerCard;
  if (right) { quiz.score++; paint(card.content.teeth.get(card.content.tooth), GREEN); }
  else { paint(card.content.teeth.get(card.content.tooth), RED); paint(quiz.answerCard.content.teeth.get(quiz.target), GREEN); }
  flashPanel(right ? 'right' : 'wrong', right ? 1300 : 2600);
  $('q').innerHTML = right ? `✓ Correct — card <b>${card.letter}</b>`
    : `✗ Card ${card.letter} shows tooth ${card.content.tooth}. The answer was card <b>${quiz.answerCard.letter}</b> (${quiz.target}, ${toothName(quiz.target)})`;
  say(right ? 'Correct' : `No, the answer was card ${quiz.answerCard.letter}`);
  setTimeout(() => { quiz.i++; if (quiz.i >= quiz.order.length) finish(); else ask(); }, right ? 1300 : 2600);
}
function finish() {
  quiz.state = 'done';
  $('score').textContent = `${quiz.score} / ${quiz.order.length}`;
  $('left').textContent = quiz.leaves ? `Left the quiz page ${quiz.leaves} time${quiz.leaves > 1 ? 's' : ''}` : 'Stayed on the quiz the whole time';
  $('done').classList.add('show');
  say(`You scored ${quiz.score} out of ${quiz.order.length}`);
}
function flashPanel(kind, ms) {
  const p = $('panel'); p.classList.remove('right', 'wrong'); void p.offsetWidth; p.classList.add(kind);
  clearTimeout(flashPanel.t); flashPanel.t = setTimeout(() => p.classList.remove(kind), ms);
}
function say(text) {
  if (!quiz.speak || !('speechSynthesis' in window)) return;
  try { speechSynthesis.cancel(); const u = new SpeechSynthesisUtterance(text); u.rate = 0.95; speechSynthesis.speak(u); } catch { /* no voice */ }
}
$('again').addEventListener('click', startQuiz);
$('voiceBtn').addEventListener('click', () => {
  quiz.speak = !quiz.speak;
  $('voiceBtn').setAttribute('aria-pressed', String(quiz.speak));
  $('voiceBtn').textContent = quiz.speak ? '🔊' : '🔇';
  if (!quiz.speak && 'speechSynthesis' in window) speechSynthesis.cancel();
});
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden' && quiz.state === 'asking') quiz.leaves++;
  if (document.visibilityState === 'visible' && running) video.play().catch(() => {});
});

// ---------- choosing: hold the centre circle on a card, or tap it ----------
let aimCard = null, aimStart = 0;
function cardScreenPos(card) {
  const v = new THREE.Vector3(0, 0, 0.02).applyMatrix4(card.anchor.matrixWorld).project(camera);
  const r = glCanvas.getBoundingClientRect();
  return { x: r.left + (v.x + 1) / 2 * r.width, y: r.top + (1 - v.y) / 2 * r.height, ok: v.z < 1 };
}
function visibleCards(now) { return cards.filter((c) => now - c.lastSeen < LOST_AFTER_MS); }
window.addEventListener('pointerup', (e) => {
  if (!running || e.target.closest('button') || quiz.state !== 'asking') return;
  const now = performance.now(), r = glCanvas.getBoundingClientRect();
  let best = null, bestD = r.width * 0.25;
  for (const c of visibleCards(now)) {
    const p = cardScreenPos(c); const d = Math.hypot(p.x - e.clientX, p.y - e.clientY);
    if (p.ok && d < bestD) { bestD = d; best = c; }
  }
  if (best) choose(best);
});
function updateAim(now) {
  const r = glCanvas.getBoundingClientRect();
  let best = null, bestD = r.width * AIM_RADIUS;
  if (quiz.state === 'asking' && !quiz.lock) {
    for (const c of visibleCards(now)) {
      const p = cardScreenPos(c); const d = Math.hypot(p.x - (r.left + r.width / 2), p.y - (r.top + r.height / 2));
      if (p.ok && d < bestD) { bestD = d; best = c; }
    }
  }
  if (best !== aimCard) { aimCard = best; aimStart = now; }
  const frac = aimCard ? Math.min(1, (now - aimStart) / DWELL_MS) : 0;
  $('aimFill').setAttribute('stroke-dashoffset', String(201 * (1 - frac)));
  if (aimCard && frac >= 1) { const c = aimCard; aimCard = null; choose(c); }
}

// ---------- camera + detection ----------
const detectCanvas = document.createElement('canvas');
const detectCtx = detectCanvas.getContext('2d', { willReadFrequently: true });
let worker, busy = false, spare = null, lastVT = -1, running = false;
const tmpM = new THREE.Matrix4(), tmpQ = new THREE.Quaternion(), tmpP = new THREE.Vector3(), tmpS = new THREE.Vector3();

function focalPx() { return (Math.max(video.videoWidth, video.videoHeight) / 2) / Math.tan(THREE.MathUtils.degToRad(CAMERA_LONG_SIDE_FOV_DEG) / 2); }
function initWorker() {
  return new Promise((resolve, reject) => {
    worker = new Worker('js/detect-worker.js');
    worker.onerror = reject;
    worker.onmessage = (e) => { if (e.data.type === 'ready') { worker.onmessage = onResult; resolve(); } };
    worker.postMessage({ type: 'init', markers: CARDS.map(({ id, name, sizeMm, bits }) => ({ id, name, sizeMm, bits })) });
  });
}
function sendFrame() {
  if (busy || video.readyState < 2 || !video.videoWidth || video.currentTime === lastVT) return;
  lastVT = video.currentTime;
  const w = DETECT_WIDTH, h = Math.round(w * video.videoHeight / video.videoWidth);
  if (detectCanvas.width !== w || detectCanvas.height !== h) { detectCanvas.width = w; detectCanvas.height = h; spare = null; }
  detectCtx.drawImage(video, 0, 0, w, h);
  const img = detectCtx.getImageData(0, 0, w, h);
  let buf = spare && spare.byteLength === img.data.byteLength ? new Uint8ClampedArray(spare) : null;
  if (buf) buf.set(img.data); else buf = img.data;
  busy = true;
  worker.postMessage({ type: 'frame', width: w, height: h, buffer: buf.buffer, frameTime: performance.now() }, [buf.buffer]);
}
function onResult(e) {
  const msg = e.data; if (msg.type !== 'result') return;
  busy = false; spare = msg.buffer;
  const f = focalPx() * (DETECT_WIDTH / video.videoWidth);
  const K = { fx: f, fy: f, cx: detectCanvas.width / 2, cy: detectCanvas.height / 2 };
  const now = performance.now(), ts = msg.frameTime / 1000;
  for (const m of msg.markers) {
    const card = cards.find((c) => c.id === m.id); if (!card) continue;
    const size = m.sizeMm / 1000;
    const pose = estimatePose(m.corners, size, K, card.prevR);
    if (!pose) continue;
    if (now - card.lastSeen > LOST_AFTER_MS) { card.pos.reset(); card.rot.reset(); card.lastQ = null; }
    card.prevR = pose.R; card.lastSeen = now;
    const R = pose.R, t = pose.t;
    tmpM.set(R[0], R[1], R[2], t[0], -R[3], -R[4], -R[5], -t[1], -R[6], -R[7], -R[8], -t[2], 0, 0, 0, 1);
    tmpM.decompose(tmpP, tmpQ, tmpS);
    if (card.lastQ && card.lastQ.dot(tmpQ) < 0) tmpQ.set(-tmpQ.x, -tmpQ.y, -tmpQ.z, -tmpQ.w);
    const p = card.pos.filter([tmpP.x, tmpP.y, tmpP.z], ts), q = card.rot.filter([tmpQ.x, tmpQ.y, tmpQ.z, tmpQ.w], ts);
    card.anchor.position.set(p[0], p[1], p[2]);
    card.anchor.quaternion.set(q[0], q[1], q[2], q[3]).normalize();
    card.lastQ = card.anchor.quaternion.clone();
  }
}

let vw = 0, vh = 0;
function resize() {
  const r = $('stage').getBoundingClientRect();
  if (r.width !== vw || r.height !== vh) { vw = r.width; vh = r.height; renderer.setSize(vw, vh, false); }
  if (!video.videoWidth) return;
  const s = Math.max(vw / video.videoWidth, vh / video.videoHeight);
  camera.aspect = vw / vh;
  camera.fov = THREE.MathUtils.radToDeg(2 * Math.atan(vh / 2 / (focalPx() * s)));
  camera.updateProjectionMatrix();
}

function frame() {
  requestAnimationFrame(frame);
  resize(); sendFrame();
  const now = performance.now();
  const seen = visibleCards(now);
  for (const c of cards) c.anchor.visible = seen.includes(c);
  scene.updateMatrixWorld();
  updateAim(now);
  renderer.render(scene, camera);
  const asking = quiz.state === 'asking';
  $('aim').classList.toggle('show', asking && seen.length > 0);
  $('hint').classList.toggle('show', asking && seen.length === 0);
  $('hint').textContent = 'Point the phone at the cards';
}

async function start() {
  $('startBtn').disabled = true; $('startBtn').textContent = 'Starting camera…';
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } } });
    video.srcObject = stream; video.muted = true;
    await video.play().catch(() => {});
  } catch (err) {
    $('startBtn').disabled = false; $('startBtn').textContent = 'Start';
    $('startMsg').textContent = (err && err.name === 'NotAllowedError')
      ? 'Camera access was blocked. On iPhone: Settings → Safari → Camera → Allow, then reload.'
      : 'Could not start the camera: ' + ((err && err.message) || err);
    return;
  }
  $('start').style.display = 'none';
  $('panel').classList.add('show'); $('btns').classList.add('show');
  running = true;
  startQuiz();
  requestAnimationFrame(frame);
}

(async function boot() {
  if (!window.isSecureContext) { $('startMsg').textContent = 'This page needs https.'; return; }
  try { await Promise.all([loadModel(), initWorker()]); }
  catch (e) { $('startMsg').textContent = 'Could not load: ' + ((e && e.message) || e); $('startBtn').textContent = 'Error'; return; }
  $('startBtn').disabled = false; $('startBtn').textContent = 'Start';
  $('startBtn').addEventListener('click', start);
})();
