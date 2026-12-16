# Credits

## 3D monster — "Blue Demon"
- **Author:** Quaternius (https://quaternius.com)
- **Pack:** Ultimate Monsters — https://quaternius.com/packs/ultimatemonsters.html
- **File used:** `Big/glTF/BlueDemon.gltf`, packed unchanged into `models/monster.glb` by `tools/gltf_to_glb.py`
- **License:** CC0 1.0 Universal (public domain) — https://creativecommons.org/publicdomain/zero/1.0/
  (no attribution required, but we credit the author anyway — thank you, Quaternius!)

## 3D food models (menu on marker ID 2, the small 50 mm one)
All three were made with **Microsoft TRELLIS.2** (AI image-to-3D generator) —
https://github.com/microsoft/TRELLIS.2 — **MIT License**. Each is our own TRELLIS.2 output, shrunk
for phones by `tools/shrink_model.mjs` (mesh simplified, textures re-compressed as WebP, vertices
quantized; PBR materials kept).

| Dish | Source file | Site file | Triangles | Size |
|------|-------------|-----------|-----------|------|
| Tonkotsu ramen | `sample_2026-11-17T052500.614.glb` | `models/ramen.glb` | 287,073 → 48,802 | 11.23 → 2.65 MB |
| Katsudon | `katsudon.glb` | `models/katsudon.glb` | 290,719 → 52,192 | 11.03 → 2.50 MB |
| Kitsune udon | `udon.glb` | `models/udon.glb` | 276,775 → 47,050 | 9.75 → 1.92 MB |

## 3D heart (marker ID 3, markers/heart.pdf)
- **Model:** "Human Heart 3d Model" (NIH 3D entry 3DPX-022787), creator Sourav Pan / Biology Notes Online —
  https://3d.nih.gov/entries/3DPX-022787/1.01
- **License:** Public Domain, CC0 1.0 — https://creativecommons.org/publicdomain/zero/1.0/
- The file's metadata shows it was made with the Tripo AI 3D generator and exported from Blender.
- Shrunk for phones by `tools/shrink_model.mjs`: 149,992 → 25,495 triangles, 3.99 → 0.63 MB (`models/heart.glb`).
  The model has no animation; the heartbeat ("lub-dub", 70 bpm) is made in code by `js/heart.js`.

## Dental patient (marker ID 6, markers/patient.pdf)
- **Model:** `models/patient.glb`, made by the project owner with OpenAI's GPT-6 Astra in Blender 4.5 (draft v2).
  42 named parts: skin, lips, oral mucosa, gums, palates, maxilla, mandible, tongue and 32 teeth named by FDI number.
- **Status:** draft for testing. Tooth positions and shapes have NOT yet been checked by dental faculty.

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
