# WebAR monster test

Print a sheet, scan its QR code with an iPhone, and an animated 3D monster stands on the printed marker.

**Live site:** https://omaregeh.github.io/webar-monster-test/
**Markers to print:** [`markers/markers.pdf`](markers/markers.pdf) (3 pages: Large, Medium, Small)

## How it works (simple version)
1. The website opens the phone's rear camera (only after you tap **Start AR**).
2. Several times a second it shrinks the camera picture to 640 px wide and looks for the black-and-white square (an "ArUco marker").
3. Each marker has its own **ID number**, and the site knows each ID's real printed size:

   | Page | Marker ID | Black square |
   |------|-----------|--------------|
   | 1 – Large  | 0 | 150 mm |
   | 2 – Medium | 1 | 100 mm |
   | 3 – Small  | 2 | 50 mm  |

4. From the 4 corners of the square, plus its real size and the camera's field of view, it works out where the paper is in 3D. A "One Euro" filter smooths out the jitter.
5. The monster is drawn on top of the camera picture, about 1.5× the marker width tall. By default the sheet is expected to be **taped upright on a wall**, with the text at the bottom. The monster then stands upright in front of the sheet, feet at the bottom edge of the black square, facing out of the wall towards you.
6. **The medium marker (ID 1, 100 mm) opens a void portal** instead of the monster. Tape it to a wall like the large one. A round hole about 30 cm across opens in the wall, centred on the black square, with a slowly turning dark swirl around its edge. Through the hole is a deep black space (3 m) full of stars at many depths: move the phone and the near stars slide past the far ones. Some star clusters are hidden off to the sides: step left, right, up or down and look in at an angle to find them, like looking around through a window.
   - How the hole works: an invisible copy of the wall (it writes depth only, no colour) has a circle cut out of it. Anything behind the wall is hidden by it, except through the circle.
7. **The small marker (ID 2, 50 mm) is different:** it shows a life-size **food menu** instead of the monster. Lay that sheet **flat on a table**; the dish sits on it, centred on the black square, facing the text side of the page. The lighting follows the room (see below).
   - **Swipe left or right** (in the middle of the screen) for the next or previous dish: Tonkotsu Ramen → Katsudon → Kitsune Udon → back to Ramen. The dots at the bottom show which one you're on. Scrolling up or down still hides and shows Safari's toolbar.
   - Bottom left: dish name and price. Bottom right: **Ingredients** button, which turns on labels with thin lines pointing at each ingredient. Tap it again to hide them.
8. If it loses the marker for half a second, the monster disappears and a small monster in the corner says **"Look back at the marker!"**.

Tap the **top-left corner** of the screen to show or hide the debug panel (FPS, marker ID, size, distance).

## The menu: `menu.json`
Everything about the dishes is in [`menu.json`](menu.json), so you can change it without touching code:
- Order of the dishes, `name`, `price` (a number) and `currency` (CAD, for all dishes).
- `model` (the .glb file) and `widthM`, the bowl's real width in metres (0.18 = 18 cm).
- `ingredients`: each one has a `name`, and `at` = where its label line points. Leave `at` out and the ingredient is listed but not labelled (e.g. rice hidden under the katsu).

### Fixing a label that points to the wrong spot
`at` is `[x, y, z]`, measured in **bowl widths** from the centre of the bowl's bottom, looking at the sheet with its text towards you:
- `x`: **right is +**, left is −. `0.1` on an 18 cm bowl = 1.8 cm.
- `y`: height above the table. Bowls are about `0.4`–`0.75` high at the food surface. If the dot looks like it is floating, make `y` smaller; if it is buried, make it bigger.
- `z`: **towards you is +**, away (the far side) is −.

Example: the green onion dot is a bit too far right and too close to you: change `"at": [-0.02, 0.572, -0.08]` to `[-0.06, 0.572, -0.12]`. Change in steps of about 0.03–0.05, commit, wait a minute for GitHub Pages, and reload.
The points were found by rendering each bowl from straight above with a grid, looking at where each ingredient is, and then measuring the surface height at that spot.

## How the bowl's lighting matches the room
A browser can't see the room's real lights, so the site makes a good guess from the camera picture:
- **Brightness and colour:** every frame it measures how bright the picture is, its average colour, and how contrasty it is. The bowl's lights follow: brighter picture = brighter bowl, warm lamp = warmer bowl, harsh light = stronger shadow, soft light = softer.
- **Reflections:** about once a second the camera picture is turned into a blurry "surroundings" map that the bowl reflects (it also gives the bowl its soft fill light). It's rough: the phone can only see what's in front of it.
- **Shadows:** a soft contact shadow right under the bowl (always), plus a shadow from the main light.
- **Light direction:** the site can't measure this, so you set it: `MAIN_LIGHT` at the top of `js/app.js`.
  Picture the sheet on the table with its text towards you. `elevationDeg` is how high the light is (90 = overhead, 15 = low window light). `azimuthDeg` is the side it comes from (0 = far side, 90 = right, 180 = behind you, 270 = left). Tip: look at a real cup's shadow next to the sheet and set the numbers so the bowl's shadow points the same way.
- Tap the top-left corner for the debug panel: the **Room light** line shows what was measured.

## Printing
- Open `markers/markers.pdf` and print on **US Letter** paper.
- In the print dialog choose **Actual size / 100%**. **Do NOT choose "Fit to page"** or "Shrink to fit".
- After printing, measure the ruler line at the bottom of the page with a real ruler: it must be exactly **100 mm**. If it isn't, the distance shown in the debug panel will be off. Re-print with scaling set to 100%.
- Matte paper works better than glossy paper, because glossy paper reflects light.
- Keep the white border around the black square. Don't trim into it.
- Tape the sheet **upright on a wall with the text at the bottom**, and keep it flat (no bulges). If the sheet is crooked, the monster will lean the same way.

## Tweaking
All the easy settings are at the top of [`js/app.js`](js/app.js):
- `CAMERA_LONG_SIDE_FOV_DEG` (default 67): the iPhone 16 main camera's field of view. If the debug distance reads too **far**, make this number a bit smaller. If it reads too **close**, make it a bit bigger.
- `MARKER_MOUNT`: `'wall'` (default) or `'table'` (sheet lying flat, monster standing on it).
- `WALL_FEET_AT`: where the monster's feet go on a wall, in marker widths from the centre (`-0.5` = bottom edge of the black square).
- `LOST_AFTER_MS`, `MONSTER_HEIGHT_IN_MARKER_WIDTHS`, `DETECT_WIDTH`, and the smoothing settings.
- `MAIN_LIGHT`: direction of the room's main light for the bowl (see above).
- Portal (medium marker): `PORTAL_DIAMETER_M` (0.30 = 30 cm hole), `PORTAL_SPIN_SPEED` (turns per second of the swirl, 0.05), `PORTAL_STAR_COUNT` (7000), `PORTAL_DEPTH_M` (3 m of space behind the wall, at least 2).
- `BOWL_MARKER_ID` (2): which marker shows the food menu. Dishes, prices and sizes are in `menu.json`.
- The monster (large marker, ID 0) still uses `MARKER_MOUNT` / `WALL_FEET_AT` exactly as before.

## Files
| Path | What it is |
|------|------------|
| `index.html`, `css/`, `js/` | The website (plain HTML/CSS/JS, no build step) |
| `js/markers-config.js` | Marker IDs, sizes and codes. **Auto-generated** by `tools/make_markers.py` |
| `js/portal.js` | The void portal: invisible wall with a hole, black space, stars, swirling rim |
| `js/pose.js` | Works out the marker's 3D position from its corners |
| `js/detect-worker.js`, `js/detector-core.js` | Marker detection, run in the background |
| `vendor/` | Copies of three.js 0.186.1 and js-aruco2 2.0.0 (no CDN needed) |
| `models/monster.glb` | The monster (Quaternius, CC0), 591 KB |
| `menu.json` | The food menu: dishes, prices, ingredients, label points, bowl sizes |
| `models/ramen.glb` | Tonkotsu ramen (made with TRELLIS.2), 2.65 MB (shrunk from 11.23 MB) |
| `models/katsudon.glb` | Katsudon (made with TRELLIS.2), 2.50 MB (shrunk from 11.03 MB) |
| `models/udon.glb` | Kitsune udon (made with TRELLIS.2), 1.92 MB (shrunk from 9.75 MB) |
| `markers/` | The printable PDF and preview PNGs |
| `tools/` | Scripts that make the markers and check them |

## Re-making the markers (only if you change sizes or the site URL)
```bash
cd ~/webar-monster-test
python3 -m venv .venv
.venv/bin/pip install opencv-python-headless numpy reportlab "qrcode[pil]"
.venv/bin/python tools/make_markers.py
```

## Checking the markers with the browser's own detector
This runs the website's detector and pose code in Node. It checks the PDF pages (right ID, exact size in mm) and 18 fake camera views where the true distance and tilt are known.
```bash
cd ~/webar-monster-test
(cd tools && npm ci)
.venv/bin/python tools/make_test_images.py
pdftoppm -r 300 -png markers/markers.pdf tools/test_images/page300
pdftoppm -scale-to-x 640 -scale-to-y -1 -png markers/markers.pdf tools/test_images/page640
node tools/verify_markers.mjs
```
Last result: all 6 PDF pages were detected, with measured sizes of 149.9 / 100.0 / 49.9 mm. All 18 out of 18 fake camera views were detected, with distance error at most 1.5% and tilt error at most 1.6°.

## Shrinking a new AI-generated model
`tools/shrink_model.mjs` simplifies the mesh, re-compresses textures as WebP and quantizes vertices, keeping PBR materials:
```bash
cd ~/webar-monster-test/tools && npm ci
node shrink_model.mjs ../incoming/<your-model>.glb ../models/<name>.glb
```
It prints the triangle count and file size before and after.

## Testing on your computer
```bash
cd ~/webar-monster-test
python3 -m http.server 8000
```
Then open http://localhost:8000 in Chrome. (A phone can't use the camera over plain `http://`. Use the live https site for the phone.)

## Credits
See [CREDITS.md](CREDITS.md).


## Beating heart (marker ID 3)
Print `markers/heart.pdf` at 100% / Actual size. A life-size (about 12 cm) heart beats at 70 bpm and
turns slowly. Use the **Table / Wall** button (bottom right) to match where the sheet is: Table = sheet
flat, heart floats above it; Wall = sheet on a wall or monitor, heart floats upright in front of it with
its back to the wall. The phone remembers the last choice. Settings (size, hover height, wall gap,
default mode, beats per minute, squeeze strength, turning speed) are the `HEART_...` lines at the top of `js/app.js`.
To regenerate the sheet: `.venv/bin/python tools/make_markers.py` (it also rewrites `js/markers-config.js`).


## Dental patient quiz (marker ID 6)
Print `markers/patient.pdf` at 100% / Actual size and lay it flat. Stand at its text edge, behind the patient's
head (the 12 o'clock position). A life-size head lies back with its mouth open, and the quiz asks for
10 random teeth by FDI number ("Tap tooth 36"), spoken aloud too (🔊 mutes it). Tap the tooth on the head, or
for upper teeth tap it in the round **mirror** view (bottom left), which shows the upper arch reversed like a
real dental mirror. Wrong answers flash red and the right tooth flashes green. Settings are the `PATIENT_...`
and `QUIZ_...` lines at the top of `js/app.js`; the model logic is in `js/patient.js`.
The model is a draft and has not been checked by dental faculty.


## Dental card quiz (`cards.html`, four cards A-D)
Print `markers/quiz-cards.pdf` at 100% / Actual size (four 60 mm cards, ArUco IDs 5, 14, 21, 31) and spread
the cards on a table. The QR code on the sheet opens `cards.html`. Each question ("Which card shows tooth 36?",
or by name, "...the lower left first molar") puts a dental arch on every card with one tooth in orange; each
option is only visible while the phone points at its card. Choose by holding the centre circle on a card
(about 1.5 s) or by tapping it. Distractors are deliberately confusable (same tooth on the other side, a
neighbour). Questions are spoken (🔊 mutes). The end screen shows the score and how many times the student
left the page. The arches come from `models/patient.glb` (teeth only). Code: `js/cards.js`; sheet:
`tools/make_quiz_cards.py` (also writes `js/cards-config.js`).
