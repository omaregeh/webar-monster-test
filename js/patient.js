// Dental patient: a life-size head lying back on the sheet (sheet FLAT on a table),
// mouth open, for a "tap the tooth" quiz.
//
// The sheet is placed so you stand at its text edge, behind the patient's head,
// like a dentist at the 12 o'clock position, looking down into the mouth.
// Upper teeth can't be seen directly from there, so a round "dental mirror" view
// shows the upper arch (mirror-reversed, like a real mirror) and can be tapped too.
import * as THREE from 'three';

const MIRROR_LAYER = 1;
const TOOTH = /^[1-4][1-8]$/;

export function createPatient({ url }) {
  // group = the marker in table mode: +X right, +Y top of the page, +Z up out of the table
  const group = new THREE.Group();
  const holder = new THREE.Group();
  // model: +Y = top of head, +Z = face. Face up; top of head toward the text edge (you).
  holder.rotation.z = Math.PI;
  group.add(holder);

  const lights = new THREE.Group();
  const hemi = new THREE.HemisphereLight(0xffffff, 0x6b5a55, 1.8);
  hemi.up.set(0, 0, 1);
  hemi.position.set(0, 0, 1);
  const lamp = new THREE.DirectionalLight(0xffffff, 2.2);   // overhead dental lamp
  lamp.position.set(0.1, -0.3, 1);
  lights.add(hemi, lamp, lamp.target);
  lights.traverse((o) => o.layers.enable(MIRROR_LAYER));
  group.add(lights);

  const teeth = new Map();          // FDI number -> mesh
  const pickables = [];
  const materials = [];
  let ready = false, error = null, triangles = 0;
  let mirrorCam = null;

  async function load(loader) {
    try {
      const gltf = await loader.loadAsync(url);
      const model = gltf.scene;
      model.traverse((o) => {
        if (!o.isMesh) return;
        o.material = o.material.clone();
        o.material.userData.baseEmissive = o.material.emissive ? o.material.emissive.clone() : null;
        o.material.userData.baseColor = o.material.color ? o.material.color.clone() : null;
        o.material.userData.baseEI = o.material.emissiveIntensity;
        materials.push(o.material);
        o.frustumCulled = false;
        triangles += (o.geometry.index ? o.geometry.index.count : o.geometry.attributes.position.count) / 3;
        const { name, node } = partOf(o);
        o.userData.part = name;
        o.userData.partNode = node;
        pickables.push(o);
        if (TOOTH.test(name)) teeth.set(name, node);
      });
      // what the mirror sees: the upper arch only
      model.traverse((o) => {
        if (!o.isMesh) return;
        const n = o.userData.part;
        const upper = (TOOTH.test(n) && (n[0] === '1' || n[0] === '2')) || /upper gums|hard palate|maxilla/.test(n);
        if (upper) o.layers.enable(MIRROR_LAYER);
      });
      // rest the back of the head on the paper, centred on the marker
      model.updateMatrixWorld(true);
      const box = new THREE.Box3().setFromObject(model);       // model frame
      const c = box.getCenter(new THREE.Vector3());
      // holder turns the model 180° about Z: model (x, y, z) -> group (-x, -y, z) + holder.position
      holder.position.set(c.x, c.y, -box.min.z + 0.005);
      buildMirrorCamera();   // uses the model frame, so before attaching
      holder.add(model);
      ready = true;
    } catch (e) {
      error = (e && e.message) || String(e);
      console.error(e);
    }
  }

  // the part = the nearest glTF node with a name (a node with several materials
  // becomes a group of meshes named "11_1", "11_2"... under a group named "11")
  function partOf(o) {
    for (let p = o; p; p = p.parent) {
      if (p.userData && p.userData.name) return { name: p.userData.name, node: p };
    }
    return { name: o.name || '', node: o };
  }

  // mirror camera, fixed to the head: sits at the lower arch looking up at the upper arch,
  // with the front teeth at the top of the view
  function buildMirrorCamera() {
    const toGroup = (v) => new THREE.Vector3(-v.x, -v.y, v.z).add(holder.position);
    const centroid = (pred) => {
      const v = new THREE.Vector3(); let n = 0;
      for (const [k, m] of teeth) if (pred(k)) { v.add(new THREE.Box3().setFromObject(m).getCenter(new THREE.Vector3())); n++; }
      return n ? toGroup(v.multiplyScalar(1 / n)) : null;
    };
    // (called before the group is placed on the marker, so world = model frame here)
    const upper = centroid((k) => k[0] === '1' || k[0] === '2');
    const lower = centroid((k) => k[0] === '3' || k[0] === '4');
    const front = centroid((k) => k === '11' || k === '21');
    if (!upper || !lower || !front) return;
    const toUpper = upper.clone().sub(lower).normalize();
    const pos = lower.clone().addScaledVector(toUpper, -0.01);
    // camera looks along -Z: z axis = from target back to the camera
    const zAx = pos.clone().sub(upper).normalize();
    const yAx = front.clone().sub(upper); yAx.addScaledVector(zAx, -yAx.dot(zAx)).normalize(); // front teeth at the top
    const xAx = new THREE.Vector3().crossVectors(yAx, zAx).normalize();
    mirrorCam = new THREE.PerspectiveCamera(78, 1, 0.003, 1);
    mirrorCam.position.copy(pos);
    mirrorCam.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(xAx, yAx, zAx));
    mirrorCam.layers.set(MIRROR_LAYER);
    group.add(mirrorCam); // follows the marker
  }

  // ---- highlights: the tooth itself turns bright, plus a glowing shell around it ----
  const flashes = new Map(); // mesh -> {color, until, shell}
  function flash(obj, color, ms) {
    if (!obj) return;
    const col = new THREE.Color(color), until = performance.now() + ms;
    obj.traverse((m) => {
      if (!m.isMesh || m.userData.isShell) return;
      const old = flashes.get(m);
      if (old && old.shell) old.shell.removeFromParent();
      // glow shell: a slightly larger copy drawn inside-out, additive, so it shows as a halo
      if (!m.geometry.boundingBox) m.geometry.computeBoundingBox();
      const c = m.geometry.boundingBox.getCenter(new THREE.Vector3());
      const k = 1.15;   // solid outline around the tooth (a highlight, not a glow)
      const shell = new THREE.Mesh(m.geometry, new THREE.MeshBasicMaterial({
        color: col.clone().multiplyScalar(0.55), side: THREE.BackSide, transparent: true, opacity: 1 }));
      shell.userData.isShell = true;
      shell.scale.setScalar(k);
      shell.position.copy(c).multiplyScalar(1 - k);
      shell.layers.mask = m.layers.mask;
      shell.renderOrder = 10;
      m.add(shell);
      flashes.set(m, { color: col, until, shell });
    });
  }
  function clearFlashes() { for (const f of flashes.values()) f.shell && f.shell.removeFromParent(); flashes.clear(); restoreAll(); }
  function restore(mat) {
    if (mat.userData.baseEmissive) mat.emissive.copy(mat.userData.baseEmissive);
    if (mat.userData.baseColor) mat.color.copy(mat.userData.baseColor);
    if (mat.userData.baseEI !== undefined) mat.emissiveIntensity = mat.userData.baseEI;
  }
  function restoreAll() { for (const m of pickables) restore(m.material); }

  function update(tSec, opacity) {
    const now = performance.now();
    for (const m of materials) {
      m.opacity = opacity;
      const want = opacity < 0.999;
      if (m.transparent !== want) { m.transparent = want; m.needsUpdate = true; }
    }
    for (const [mesh, f] of flashes) {
      const mat = mesh.material;
      if (now >= f.until) {
        f.shell.removeFromParent(); flashes.delete(mesh); restore(mat);
        continue;
      }
      // solid, bright fill: lit colour plus strong self-light so it reads clearly in any lighting
      if (mat.color) mat.color.copy(f.color);
      if (mat.emissive) { mat.emissive.copy(f.color); mat.emissiveIntensity = 0.9; }
      f.shell.material.opacity = opacity;
    }
  }

  const ray = new THREE.Raycaster();
  // ndc: {x,y} in -1..1 for the given camera. Returns {part, tooth} of the first thing hit.
  function pick(ndc, cam, mirror = false) {
    if (!ready) return null;
    ray.setFromCamera(ndc, cam);
    ray.layers.set(mirror ? MIRROR_LAYER : 0);
    const hits = ray.intersectObjects(pickables, false).filter((h) => !h.object.userData.isShell);
    if (!hits.length) return null;
    const part = hits[0].object.userData.part;
    return { part, tooth: TOOTH.test(part) ? part : null, mesh: hits[0].object.userData.partNode || hits[0].object };
  }

  return {
    group, load, update, pick, flash, clearFlashes,
    tooth: (n) => teeth.get(n),
    get toothNames() { return [...teeth.keys()].sort(); },
    get mirrorCamera() { return mirrorCam; },
    get ready() { return ready; },
    get error() { return error; },
    get triangles() { return Math.round(triangles); },
  };
}
