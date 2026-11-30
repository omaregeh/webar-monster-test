// Beating heart on the heart marker. Two ways to show it (the Table / Wall button):
//   table: sheet lying flat - the heart floats ABOVE the paper, upright.
//   wall:  sheet taped to a wall or shown on a monitor - the heart floats IN FRONT
//          of it, upright (top of the heart = top of the page), its back to the wall.
// Switching swings the heart smoothly between the two.
//
// The heart model has no animation of its own, so the heartbeat is made here in
// code: every beat is a strong "lub" squeeze followed by a softer "dub", then a
// pause, like a real heart. If a model ever comes WITH animations, those play
// as well. The heart floats above the paper, turns slowly so you see every
// side, and casts a soft shadow on the paper that pulses with each beat.
import * as THREE from 'three';

export function createHeart({ url, heightM, hoverM, wallGapM, bpm, beatStrength, spinDegPerSec, mount = 'table' }) {
  // group = the marker: +X right, +Y top of the page, +Z out of the paper
  const group = new THREE.Group();
  const place = new THREE.Group();     // where the heart's centre sits relative to the paper
  group.add(place);
  const upright = new THREE.Group();   // model space is Y-up: table = Y out of the paper, wall = Y up the page
  place.add(upright);
  const Q_TABLE = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), Math.PI / 2);
  const Q_WALL = new THREE.Quaternion();
  const targetPos = new THREE.Vector3();
  let radiusM = heightM * 0.4;         // how far the heart sticks out sideways (set when it loads)
  const float = new THREE.Group();     // gentle bob
  upright.add(float);
  const spin = new THREE.Group();      // slow turn
  float.add(spin);
  const beat = new THREE.Group();      // heartbeat squeeze, about the heart's centre
  spin.add(beat);

  // Lights fixed to the table, so they stay put as you walk around.
  const hemi = new THREE.HemisphereLight(0xfff4ee, 0x3a2626, 1.6); // sky = up from the table
  upright.add(hemi);
  const key = new THREE.DirectionalLight(0xffffff, 2.4);
  key.position.set(0.4, 1.0, 0.7);
  upright.add(key, key.target);
  const rim = new THREE.DirectionalLight(0xffe0d8, 1.2);           // from behind, to outline it
  rim.position.set(-0.5, 0.6, -0.9);
  upright.add(rim, rim.target);

  // soft round shadow on the paper
  const sc = document.createElement('canvas');
  sc.width = sc.height = 128;
  const g = sc.getContext('2d');
  const grad = g.createRadialGradient(64, 64, 4, 64, 64, 64);
  grad.addColorStop(0, 'rgba(0,0,0,0.5)');
  grad.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 128, 128);
  const shadowMat = new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(sc), transparent: true, depthWrite: false });
  const shadow = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), shadowMat);
  shadow.position.z = 0.0005;
  shadow.scale.set(heightM * 0.9, heightM * 0.9, 1);
  group.add(shadow);

  const materials = [];
  let mixer = null, ready = false, error = null, triangles = 0;

  async function load(loader) {
    try {
      const gltf = await loader.loadAsync(url);
      const model = gltf.scene;
      model.traverse((o) => {
        if (!o.isMesh) return;
        o.frustumCulled = false;
        // Some generated models have no normals; without them the lighting looks flat.
        if (!o.geometry.attributes.normal) o.geometry.computeVertexNormals();
        o.material = o.material.clone();
        materials.push(o.material);
        triangles += (o.geometry.index ? o.geometry.index.count : o.geometry.attributes.position.count) / 3;
      });
      model.updateMatrixWorld(true);
      const box = new THREE.Box3().setFromObject(model);
      const size = box.getSize(new THREE.Vector3());
      const center = box.getCenter(new THREE.Vector3());
      model.position.copy(center).multiplyScalar(-1);   // centre it, so the beat squeezes about the middle
      beat.scale.setScalar(1);
      const fit = new THREE.Group();
      fit.scale.setScalar(heightM / Math.max(1e-6, size.y));
      fit.add(model);
      beat.add(fit);
      radiusM = (Math.max(size.x, size.z) / 2) * (heightM / Math.max(1e-6, size.y));
      setMount(mount, true);
      if (gltf.animations && gltf.animations.length) {
        mixer = new THREE.AnimationMixer(model);
        for (const clip of gltf.animations) mixer.clipAction(clip).play();
      }
      ready = true;
    } catch (e) {
      error = (e && e.message) || String(e);
      console.error(e);
    }
  }

  // 0..1 heartbeat shape over one beat: "lub" at the start, softer "dub" just after.
  const bump = (x, at, width) => Math.exp(-((x - at) * (x - at)) / (2 * width * width));
  function beatShape(phase) {
    return bump(phase, 0.06, 0.035) + 0.6 * bump(phase, 0.24, 0.04);
  }

  // 'table' or 'wall'. instant = jump there without the swing animation.
  function setMount(m, instant = false) {
    mount = m === 'wall' ? 'wall' : 'table';
    if (mount === 'table') targetPos.set(0, 0, hoverM + heightM / 2);
    else targetPos.set(0, 0, wallGapM + radiusM); // centred on the marker, back just off the wall
    if (instant) { place.position.copy(targetPos); upright.quaternion.copy(mount === 'table' ? Q_TABLE : Q_WALL); }
  }
  setMount(mount, true);

  // opacity: 0..1 fade from marker tracking
  function update(tSec, dt, opacity) {
    shadowMat.opacity = opacity;
    if (!ready) return;
    const phase = (tSec * bpm / 60) % 1;
    const b = beatShape(phase);
    // squeeze: slightly narrower and shorter when it contracts
    const s = 1 - beatStrength * b;
    beat.scale.set(s, 1 - beatStrength * 0.7 * b, s);
    spin.rotation.y += THREE.MathUtils.degToRad(spinDegPerSec) * dt;
    float.position.y = Math.sin(tSec * 0.9) * heightM * 0.03;
    // swing towards the chosen mount (about half a second)
    const k = 1 - Math.exp(-dt * 8);
    place.position.lerp(targetPos, k);
    upright.quaternion.slerp(mount === 'table' ? Q_TABLE : Q_WALL, k);
    // shadow on the paper: under the heart (table) or behind it on the wall (fainter, wider)
    const sh = (mount === 'table' ? heightM * 0.9 : heightM * 1.0) * (1 - 0.1 * b);
    shadow.scale.set(sh, sh, 1);
    shadowMat.opacity = opacity * (mount === 'table' ? 1 : 0.6);
    if (mixer) mixer.update(dt);
    for (const m of materials) {
      m.opacity = opacity;
      const want = opacity < 0.999;
      if (m.transparent !== want) { m.transparent = want; m.needsUpdate = true; }
    }
  }

  return {
    group, load, update, setMount,
    get mount() { return mount; },
    get ready() { return ready; },
    get error() { return error; },
    get triangles() { return Math.round(triangles); },
  };
}
