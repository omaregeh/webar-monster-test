# Credits

## 3D monster — "Blue Demon"
- **Author:** Quaternius (https://quaternius.com)
- **Pack:** Ultimate Monsters — https://quaternius.com/packs/ultimatemonsters.html
- **File used:** `Big/glTF/BlueDemon.gltf`, packed unchanged into `models/monster.glb` by `tools/gltf_to_glb.py`
- **License:** CC0 1.0 Universal (public domain) — https://creativecommons.org/publicdomain/zero/1.0/
  (no attribution required, but we credit the author anyway — thank you, Quaternius!)

## 3D ramen bowl
- **Made with:** Microsoft TRELLIS.2 (AI image-to-3D generator) — https://github.com/microsoft/TRELLIS.2
- **TRELLIS.2 license:** MIT License
- **File used:** our own TRELLIS.2 output, shrunk for phones by `tools/shrink_model.mjs`
  (mesh simplified 287k → 49k triangles, textures re-compressed as WebP, vertices quantized;
  PBR materials kept) into `models/ramen.glb`
- Shown only on marker ID 2 (the small 50 mm one).

## Libraries (copied into `vendor/`, no CDN)
- **three.js 0.186.1** — MIT License — https://github.com/mrdoob/three.js — `vendor/three/LICENSE`
- **js-aruco2 2.0.0** (Damiano Falcioni, based on js-aruco by Juan Mellado) — MIT License —
  https://github.com/damianofalcioni/js-aruco2 — `vendor/js-aruco2/LICENSE.txt`

## Dev-only tools (not part of the website)
- **glTF Transform 4.5.1** (Don McCurdy) — MIT License — https://gltf-transform.dev
- **meshoptimizer** (Arseny Kapoulkine) — MIT License — https://github.com/zeux/meshoptimizer
- **sharp** — Apache 2.0 License — https://sharp.pixelplumbing.com

## Marker codes
- ArUco `DICT_4X4_50` marker codes, generated with OpenCV (Apache 2.0) — https://opencv.org
