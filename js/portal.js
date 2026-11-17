// Void portal: a round hole in the wall with a starfield deep behind it.
//
// How the "hole" works: an invisible wall (a huge plane that writes only depth,
// no colour) is drawn first, with a circle cut out of it. Everything behind the
// wall - a black box and the stars - then fails the depth test except where
// you look through the circle. The camera picture shows through everywhere
// else, so it looks like a real hole in your wall.
import * as THREE from 'three';

export function createPortal({ diameterM, spinSpeed, starCount, depthM }) {
  const R = diameterM / 2;
  const group = new THREE.Group();
  const uRadius = { value: R };
  const uTime = { value: 0 };

  // ---- 1. invisible wall with a round hole (depth only) ----
  const occluder = new THREE.Mesh(new THREE.PlaneGeometry(40, 40), new THREE.ShaderMaterial({
    uniforms: { uRadius },
    vertexShader: /* glsl */`
      varying vec2 vP;
      void main() { vP = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: /* glsl */`
      uniform float uRadius;
      varying vec2 vP;
      void main() { if (length(vP) < uRadius) discard; gl_FragColor = vec4(0.0); }`,
    colorWrite: false,
  }));
  occluder.renderOrder = -10; // before everything else
  occluder.frustumCulled = false;
  group.add(occluder);

  // ---- 2. the void: a big black box behind the wall, seen from inside ----
  const W = Math.max(6, depthM * 2); // wide enough that angled views only find black
  const box = new THREE.Mesh(new THREE.BoxGeometry(W, W, depthM),
    new THREE.MeshBasicMaterial({ color: 0x000000, side: THREE.BackSide }));
  box.position.z = -depthM / 2; // front face (culled) sits on the wall
  box.frustumCulled = false;
  group.add(box);

  // ---- 3. the wall's thickness: a short dark tube just inside the opening ----
  const lipDepth = 0.035;
  const lipGeo = new THREE.CylinderGeometry(R, R, lipDepth, 96, 1, true);
  lipGeo.rotateX(Math.PI / 2); // axis along Z
  const lip = new THREE.Mesh(lipGeo, new THREE.ShaderMaterial({
    side: THREE.BackSide,
    vertexShader: /* glsl */`
      varying float vZ;
      void main() { vZ = position.z; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: /* glsl */`
      varying float vZ;
      void main() {
        float k = clamp(vZ / ${lipDepth.toFixed(4)} + 0.5, 0.0, 1.0); // 1 at the wall surface, 0 deep
        gl_FragColor = vec4(vec3(0.09 * k * k), 1.0);
      }`,
  }));
  lip.position.z = -lipDepth / 2;
  lip.frustumCulled = false;
  group.add(lip);

  // ---- 4. stars: one Points cloud, positions baked once ----
  const pos = [], size = [], bright = [], tw = [];
  const rnd = (a, b) => a + Math.random() * (b - a);
  const gauss = () => { let s = 0; for (let i = 0; i < 4; i++) s += Math.random(); return (s - 2) / 0.58; };
  const addStar = (x, y, z, s, b, twinkle) => {
    pos.push(x, y, z); size.push(s); bright.push(b);
    tw.push(rnd(0, 6.283), twinkle ? rnd(0.4, 1.4) : 0);
  };
  const half = W / 2 - 0.05;

  // hidden clusters: off to the sides and deep, outside what you see looking straight in
  const clusterShare = 0.25;
  const nClusters = 8;
  const VIEW_DIST = 0.5; // typical phone-to-wall distance, used to hide the clusters from a straight-on view
  for (let c = 0; c < nClusters; c++) {
    const ang = (c / nClusters) * Math.PI * 2 + rnd(-0.25, 0.25);
    const d = 0.6 + ((c * 0.37) % 1) * (Math.min(depthM, 3.5) - 0.8); // spread over the depth
    const radius = rnd(0.06, 0.14) * (0.6 + d * 0.3);
    const seenStraightOn = R * (VIEW_DIST + d) / VIEW_DIST;       // how far out you can see at that depth
    const lateral = Math.min(half - radius * 2, seenStraightOn * 1.1 + radius * 1.3);
    const cx = Math.cos(ang) * lateral, cy = Math.sin(ang) * lateral, cz = -d;
    const n = Math.round(starCount * clusterShare / nClusters);
    for (let i = 0; i < n; i++) {
      const g = Math.abs(gauss());
      addStar(cx + gauss() * radius, cy + gauss() * radius, Math.min(-0.05, cz + gauss() * radius * 0.6),
        rnd(2.0, 3.8), Math.min(1, rnd(0.5, 0.95) + (g < 0.6 ? 0.2 : 0)), Math.random() < 0.06);
    }
  }
  // the main field: many depths, more of them near, for strong parallax
  const nField = starCount - pos.length / 3;
  for (let i = 0; i < nField; i++) {
    const z = -(0.04 + (depthM - 0.08) * Math.pow(Math.random(), 1.5));
    const L = Math.min(half, R * 1.4 + -z * 1.3); // a cone a bit wider than the opening's view
    const faint = Math.random() < 0.7;
    addStar(rnd(-L, L), rnd(-L, L), z,
      faint ? rnd(1.2, 2.4) : rnd(2.2, 4.2),
      faint ? rnd(0.18, 0.5) : rnd(0.55, 1.0),
      faint && Math.random() < 0.08);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('aSize', new THREE.Float32BufferAttribute(size, 1));
  geo.setAttribute('aBright', new THREE.Float32BufferAttribute(bright, 1));
  geo.setAttribute('aTw', new THREE.Float32BufferAttribute(tw, 2));
  const uPx = { value: 1 };
  const stars = new THREE.Points(geo, new THREE.ShaderMaterial({
    uniforms: { uTime, uPx },
    vertexShader: /* glsl */`
      attribute float aSize;
      attribute float aBright;
      attribute vec2 aTw;
      uniform float uTime, uPx;
      varying float vB;
      varying float vTint;
      void main() {
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        gl_Position = projectionMatrix * mv;
        float twinkle = aTw.y > 0.0 ? 0.45 + 0.55 * (0.5 + 0.5 * sin(uTime * aTw.y + aTw.x)) : 1.0;
        float s = aSize * uPx / max(0.05, -mv.z);   // closer = bigger
        // tiny stars stay 1 px and get dimmer instead of flickering
        vB = aBright * twinkle * clamp(s, 0.25, 1.0);
        gl_PointSize = clamp(s, 1.0, 5.0 * uPx);
        vTint = fract(aTw.x * 7.31);
      }`,
    fragmentShader: /* glsl */`
      varying float vB;
      varying float vTint;
      void main() {
        float d = length(gl_PointCoord - 0.5);
        float a = smoothstep(0.5, 0.05, d);
        // white, some very slightly cool grey
        vec3 col = mix(vec3(1.0), vec3(0.84, 0.88, 0.96), step(0.6, vTint));
        gl_FragColor = vec4(col * vB * a * a, 1.0);
      }`,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  }));
  stars.renderOrder = 1;
  stars.frustumCulled = false;
  group.add(stars);

  // ---- 5. the rim: dark spiral bands turning inward, faint light edge ----
  const rimOuter = 1.6; // swirl reaches out to 1.6x the opening's radius
  const rim = new THREE.Mesh(new THREE.PlaneGeometry(R * 2 * rimOuter, R * 2 * rimOuter), new THREE.ShaderMaterial({
    uniforms: { uRadius, uTime, uSpin: { value: spinSpeed } },
    vertexShader: /* glsl */`
      varying vec2 vP;
      void main() { vP = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: /* glsl */`
      uniform float uRadius, uTime, uSpin;
      varying vec2 vP;
      void main() {
        float r = length(vP);
        float outer = uRadius * ${(rimOuter - 0.05).toFixed(3)};
        if (r < uRadius || r > outer) discard;
        float t = (r - uRadius) / (outer - uRadius);       // 0 at the hole's edge, 1 at the outside
        float ang = atan(vP.y, vP.x);
        float lr = log(r / uRadius);
        float turn = uTime * uSpin * 6.2831853;
        // logarithmic spirals; as time goes on the bands move inward
        float b1 = smoothstep(0.25, 0.75, 0.5 + 0.5 * sin(5.0 * ang + 16.0 * lr + turn * 5.0));
        float b2 = 0.5 + 0.5 * sin(11.0 * ang + 30.0 * lr + turn * 8.0 + 1.7);
        float bands = b1 * 0.75 + b2 * 0.25;                 // 0 = black arm, 1 = grey arm
        // black near the hole; black and deep grey spiral arms further out
        float g = mix(0.015, 0.26, bands) * smoothstep(0.0, 0.45, t);
        // the arms fade out into the wall at different radii, so the wall
        // looks dragged in along the spiral rather than covered by a ring
        float reach = mix(0.55, 1.0, b1);
        float alpha = 1.0 - smoothstep(0.1, reach, t);
        // very faint thin light edge so the circle reads against the wall
        float edgeW = uRadius * 0.018;
        float edge = exp(-pow((r - uRadius - edgeW) / edgeW, 2.0));
        vec3 col = vec3(g) + vec3(0.42, 0.44, 0.48) * edge * 0.55;
        alpha = max(alpha, edge * 0.6);
        gl_FragColor = vec4(col, alpha);
      }`,
    transparent: true,
    depthWrite: false,
  }));
  rim.position.z = 0.0015; // a hair in front of the wall
  rim.renderOrder = 2;
  rim.frustumCulled = false;
  group.add(rim);

  return {
    group,
    starCount: pos.length / 3,
    // open: 0 = closed, 1 = fully open (the opening grows from the centre)
    update(timeS, open, pixelRatio) {
      const e = open * open * (3 - 2 * open);
      uRadius.value = Math.max(1e-4, R * e);
      lip.scale.set(Math.max(1e-4, e), Math.max(1e-4, e), 1);
      uTime.value = timeS;
      uPx.value = pixelRatio;
    },
  };
}
