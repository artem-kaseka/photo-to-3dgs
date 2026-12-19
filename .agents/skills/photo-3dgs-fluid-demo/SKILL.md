---
name: photo-3dgs-fluid-demo
description: >-
  Turn any still photograph into an interactive Vite + TypeScript + Three.js
  (WebGL2) 3D Gaussian Splatting and real-time GLSL multi-element showcase
  (water, fire, smoke, steam, fog, rain, snow, pollen, wind waves, neon
  reflections) with offline ML pass extraction (Depth Anything V2, Marigold
  Normals, SAM 2.1), 5 live diagnostic render passes (Beauty, Split Normals,
  Point Cloud, White Model Clay/AO, Motion Vectors) plus a split-screen wipe,
  pixel-locked photo edits, deterministic headless Chrome + ffmpeg MP4
  recording (16:9, 1:1, or 4:5; multi-pass or HUD-free beauty loop), and
  procedural 48 kHz stereo ambient audio.
---

# Photo-to-3DGS + Real-Time Multi-Element Lookdev Demo

Convert a reference photograph into a crisp, 60 FPS interactive Three.js showcase backed by ML-extracted pixel-registered pass maps, 58k photo-sampled 3D Gaussian Splats, dual-phase flow-map advection, multi-element volumetric/particle GLSL shaders, 5 diagnostic render passes with a draggable split-screen wipe, deterministic H.264 demo recording, and synchronized spatial `48 kHz` stereo sound.

Bundled helpers & references:
- [record_demo.mjs](./scripts/record_demo.mjs) — Vite preview + headless Chrome (Metal/ANGLE WebGL2) CDP + `ffmpeg` capture CLI (`--inspect`, `--record`, `--beauty-only`, `--hide-hud`, `--square`, `--4x5`).
- [shader-and-bake-guide.md](./references/shader-and-bake-guide.md) — 5-pass texture contract, offline ML baking (`Depth Anything V2`, `Marigold Normals`, `SAM 2.1`), fire/fog/rain/steam/neon shader recipes, procedural stereo audio, and GLSL ES 1.00 pitfalls/fixes.
- [project-architecture.md](./references/project-architecture.md) — file layout, `renderOrder 0..6` stacking, dual `EffectComposer`, `?demo=1` hook contract, interactive `Sound: Off/On` toggle, camera framing math, and multi-element scene adaptations.

---

## End-to-End Workflow

### 1. Bake Registered Pass Maps (Offline ML First)
Write `scripts/bake_scene_assets.py` following [shader-and-bake-guide.md](./references/shader-and-bake-guide.md) to emit 5 aligned assets into `public/assets/`:
- `albedo.jpg` (`SRGBColorSpace`), `water_mask.png`, `depth.png`, `normal.png`, `flow_map.png` (all data maps `NoColorSpace`, `flipY = false`), plus a 2×2 `bake_debug.jpg` (`[SRC+Masks | Mask RGB | Depth*AO | Flow RG]`).
- Use real ML extraction on local MPS/CUDA (`PYTORCH_ENABLE_MPS_FALLBACK=1 HF_HUB_OFFLINE=1`):
  - **Depth Anything V2 Large** (`depth-anything/Depth-Anything-V2-Large-hf`) for geometry depth, suppressing bright-flame/emissive spikes so light pools never bulge outward.
  - **Marigold Normals v1.1 fp16** (`prs-eth/marigold-normals-v1-1`) for surface normals.
  - **SAM 2.1 Large** (`facebook/sam2.1-hiera-large`) with positive/negative prompts + tight bounding-box guards for grounded figures, animals, boats, tents, and emergent boulders.

**Gate 1:** Visually inspect `bake_debug.jpg` with `read_file` before writing or running shaders. Confirm clean subject outlines, accurate fluid/medium boundaries, no bright-spot depth inversion, and smooth obstacle-deflected flow vectors.

### 2. Optional: Add or Edit Subjects Pixel-Locked
When asked to add or edit an object inside an existing plate (e.g., *"add dog near man"*):
1. Edit the **original high-res plate** via the `image-generator` subagent, matching camera angle, low-light rim color, ground reflection, and film grain.
2. Composite **only a feathered elliptical patch** with local ring color matching onto the pristine original plate so 95%+ of pixels stay locked.
3. Extract the new upright silhouette mask strictly from the body bbox (excluding flat ground reflections), exclude it from active flow masks, extrude its height in `depth.png`, and add base contact AO.
4. Visually inspect both `composite_crop.jpg` and the updated `bake_debug.jpg` before rebuilding.

### 3. Build the Vite + TypeScript + Three.js Scene
Follow [project-architecture.md](./references/project-architecture.md):
- `320×320` depth-displaced environment mesh (`terrain.vert/frag.glsl`) with subtle canopy wind sway, riverbed trough recess (`- smoothstep(0.08, 0.38, mask) * 0.14`), and physically-based 3D inverse-square flickering point light when fire/lanterns are present.
- `280×280` live fluid/medium mesh (`medium.vert/frag.glsl`) with dual-phase flow-map advection clamped by active mask, smooth anti-aliased ripples in Modes 1 & 3, and world-space optical-flow arrows (`sdSeg`) in Mode 4.
- Instanced 3DGS splat layer (`~58k` photo-sampled splats + `SplatLoader.ts` for `.ply`/`.splat` uploads) with `uSplatScale` crossfade (`0.90 → 0.42`).
- Optional volumetric/particle layers (`renderOrder 3..6`): drifting fire-lit fog curtains, curling smoke/steam plumes, additive roaring flame tongues, diagonal sunbeams, slanted instanced rain streak quads, rising embers, floating bokeh pollen, or falling snow. **Hide all volumetric/particle overlays whenever `uRenderMode != 0`.**
- Dual `EffectComposer` + selective `UnrealBloomPass` feeding `composite.frag.glsl` (gentle rolloff, `linearToSRGB`, animated 35mm grain, 1 px split divider). Keep diagnostic passes ungraded unless `postOnDiagnostic` is toggled on.
- Expose `?demo=1` deterministic hook (`window.__PHOTO_3DGS_DEMO__`), include an inline SVG favicon in `index.html`, and add a non-demo-mode `Sound: Off/On` pill button wired to `./assets/ambient.m4a`.

### 4. Build & Visually Inspect All 6 Passes
```bash
npm run build
node ~/.gemini/config/skills/photo-3dgs-fluid-demo/scripts/record_demo.mjs \
  --project "$PWD" --inspect [--square | --4x5] --scratch "$SCRATCH_DIR"
```
**Gate 2:** Confirm **`Console errors: 0`** and **`Relevant warnings: 0`**, then inspect all 6 PNGs (`beauty.png`, `normals.png`, `pointcloud.png`, `whitemodel.png`, `motionvectors.png`, `split.png`) with `read_file`:
- Verify photorealistic fidelity against the source photo (no double-gamma washout, no milky water sheets, no flat orange fire haze disks, no hard fog quad edges).
- Verify moving fire silhouettes visually across a multi-frame time strip (`t = 0.0, 0.25, 0.50, 0.75 s`) whenever fire is featured.
- Check `normals.png`, `whitemodel.png`, and `motionvectors.png` for zero terrain z-fighting holes, zero lime-green normal casts, and clean obstacle cutouts.
- Check edge-to-edge framing for `16:9`, `1:1`, or `4:5` with zero black corners.

### 5. Record Deterministic Social Demos (Multi-Pass + Clean Beauty Loop)
```bash
node ~/.gemini/config/skills/photo-3dgs-fluid-demo/scripts/record_demo.mjs \
  --project "$PWD" --record [--square | --4x5] \
  --out "$PWD/demo-x-1x1.mp4" --scratch "$SCRATCH_DIR"

node ~/.gemini/config/skills/photo-3dgs-fluid-demo/scripts/record_demo.mjs \
  --project "$PWD" --record [--square | --4x5] --beauty-only --hide-hud \
  --out "$PWD/demo-x-1x1-clean.mp4" --scratch "$SCRATCH_DIR"
```
Default 6-beat 16 s choreography (`30 fps`, H.264 High@4.2, `yuv420p`, `crf 17`, `+faststart`):
1. `0.0–2.8 s`: Fullscreen **Beauty** hero hold
2. `2.8–6.2 s`: **Split View (`Beauty` | `Split Normals`)** wipe sweep
3. `6.2–9.2 s`: **Split View (`Beauty` | `Motion Vectors`)** wipe sweep
4. `9.2–11.4 s`: Fullscreen **White Model (Clay + AO)**
5. `11.4–13.8 s`: **Point Cloud** → `splatScale` (`0.18 → 1.0`) morph into **Beauty**
6. `13.8–16.0 s`: Closing **Beauty** hero hold

### 6. Synthesize & Mux Spatial 48 kHz Stereo Audio + Final Verification
1. Synthesize a seamless 16.0 s equal-power looped stereo bed (`numpy` + `scipy.signal`) matching the scene's elements (panned river, crackling fire + rain-on-coals sizzle, steam jets, umbrella patter, songbirds, or neon buzz phase-locked to the shader's `neonFlicker()`).
2. Normalize via `ffmpeg` (`loudnorm=I=-16:TP=-1.5:LRA=9`) to `public/assets/ambient.m4a` (`192 kbps AAC, 48 kHz stereo`) and confirm zero clipping (`volumedetect` `max_volume < -0.1 dB`).
3. Mux into both MP4s (`-c:v copy -c:a copy -shortest -movflags +faststart`), rebuild `dist/` so `ambient.m4a` is bundled, and verify:
```bash
ffprobe -v error -show_entries stream=codec_name,width,height,r_frame_rate,sample_rate,channels,duration \
  -show_entries format=size -of default=noprint_wrappers=1 "$OUT_MP4"
```
**Gate 3:** Visually inspect both `contact-sheet*.jpg` via `read_file`, confirm `h264` + `aac 48000 Hz stereo`, and confirm `Console errors: 0`.

---

## Non-Negotiable Invariants
- Never ship unverified shader edits: always run `--inspect` and view rendered PNGs after GLSL/bake changes.
- Keep `ShaderMaterial` GLSL ES 1.00 compatible (explicit `mat3Transpose`, 3-column `mat3` constructors, `max(x, 0.0001)` before fractional `pow`).
- Always encode `Split Normals` (Mode 1) in blue-up tangent space (`normalize(vec3(N.x * 2.4, N.z * 2.4, max(N.y * 0.62, 0.18)))`) to avoid oblique camera lime-green cast.
- Always recess terrain beneath active fluid (`- smoothstep(0.08, 0.38, mask) * 0.14`) and lift the fluid mesh (`max(hC, -0.02) + mix(-0.03, 0.09, smoothstep(0.06, 0.36, mask))`) to prevent wave-trough z-fighting.
- Keep `White Model` AO floor `>= 0.44` so dark foliage and alleys never collapse into solid black pits.
- Never fake firelight with a flat additive orange haze disk; use 3D inverse-square normal-facing light multiplying photo albedo and AO, and animate tall flame silhouettes with dual-phase upward advection + volumetric flame tongues.
- Hide all volumetric beauty overlays (fog, smoke, steam, flames, sunbeams, rain, embers) when `uRenderMode != 0` so diagnostic passes stay clean.
- Use circular pinpoint Gaussians (`fract()` + jitter + `exp(-dot(d,d)*32.0)`) for snow/quartz sparkles, never square `floor()` grid cells.
- Call `np.ascontiguousarray(...)` before `cv2.putText` on reversed OpenCV colormap arrays.
- Never leave temporary Chrome profiles or running Vite preview processes behind.
