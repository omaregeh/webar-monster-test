// Dev-only: shrink an AI-generated .glb for the phone (simplify mesh, compress
// textures, quantize vertices) while keeping its PBR materials.
//
//   cd tools && npm ci
//   node shrink_model.mjs ../incoming/<input>.glb ../models/ramen.glb
//
// Settings below are the ones used for models/ramen.glb.
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { weld, simplify, dedup, prune, quantize, textureCompress } from '@gltf-transform/functions';
import { MeshoptSimplifier } from 'meshoptimizer';
import sharp from 'sharp';
import { statSync } from 'node:fs';

const TARGET_RATIO = 0.17;     // keep ~17% of the triangles
const MAX_ERROR = 0.002;       // max shape error, as a fraction of the model size (0.2%)
const BASE_COLOR_PX = 2048;    // colour texture size (most visible)
const OTHER_TEX_PX = 1024;     // metal/roughness etc.
const WEBP_QUALITY = 85;

const [input, output] = process.argv.slice(2);
if (!input || !output) { console.error('usage: node shrink_model.mjs in.glb out.glb'); process.exit(1); }

await MeshoptSimplifier.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
const doc = await io.read(input);

const tris = () => doc.getRoot().listMeshes().flatMap((m) => m.listPrimitives())
  .reduce((n, p) => n + (p.getIndices() ? p.getIndices().getCount() : p.getAttribute('POSITION').getCount()) / 3, 0);
const before = tris();

await doc.transform(
  dedup(),
  weld(),
  simplify({ simplifier: MeshoptSimplifier, ratio: TARGET_RATIO, error: MAX_ERROR }),
  textureCompress({ encoder: sharp, targetFormat: 'webp', quality: WEBP_QUALITY,
    slots: /^baseColor/, resize: [BASE_COLOR_PX, BASE_COLOR_PX] }),
  textureCompress({ encoder: sharp, targetFormat: 'webp', quality: WEBP_QUALITY,
    slots: /^(?!baseColor)/, resize: [OTHER_TEX_PX, OTHER_TEX_PX] }),
  // 14-bit positions (~0.01 mm on an 18 cm bowl), 10-bit normals (smooth shading)
  quantize({ quantizePosition: 14, quantizeNormal: 10, quantizeTexcoord: 12 }),
  prune(),
);
await io.write(output, doc);

const mb = (f) => (statSync(f).size / 1e6).toFixed(2) + ' MB';
console.log(`triangles: ${before.toLocaleString()} -> ${tris().toLocaleString()}`);
console.log(`file size: ${mb(input)} -> ${mb(output)}`);
for (const t of doc.getRoot().listTextures()) {
  const s = t.getSize();
  console.log(`texture ${t.getMimeType()} ${s ? s.join('x') : '?'} ${(t.getImage().byteLength / 1e3).toFixed(0)} KB`);
}
