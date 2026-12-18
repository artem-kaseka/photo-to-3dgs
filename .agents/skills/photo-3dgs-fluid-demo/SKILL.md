---
name: photo-3dgs-fluid-demo
description: >-
  Turn any still photograph into an interactive Vite + TypeScript + Three.js
  (WebGL2) 3D Gaussian Splatting + real-time GLSL fluid showcase with 5 live
  diagnostic render passes (Beauty, Split Normals, Point Cloud, White Model
  Clay/AO, Motion Vectors) plus a split-screen wipe, pixel-locked photo edits
  (via image-generator), and deterministic headless Chrome + ffmpeg MP4 demo
  recording (16:9, 1:1, or 4:5). Use whenever asked to animate a photo into a
  3DGS/WebGL fluid demo, add a real-time water/rapids/surf/lava/rain/cloud flow
  shader to an image, build multi-pass lookdev visualizations from a reference
  picture, add or edit subjects inside such a scene, or record X/social demo clips.
---

# Photo-to-3DGS + Real-Time Fluid Lookdev Demo

Convert a reference photograph into a crisp, 60 FPS interactive Three.js showcase backed by pixel-registered pass maps, 58k photo-sampled 3D Gaussian Splats, dual-phase flow-map advection, 5 diagnostic render passes with a draggable split-screen wipe, and deterministic H.264 demo recording.

Bundled helpers & references:
- [record_demo.mjs](./scripts/record_demo.mjs) — generalized Vite preview + headless Chrome (Metal/ANGLE WebGL2) CDP + `ffmpeg` capture CLI (`--inspect`, `--record`, `--square`, `--4x5`).
- [shader-and-bake-guide.md](./references/shader-and-bake-guide.md) — 5-pass texture channel contract, Python baking & obstacle dipole flow blueprint, pixel-locked subject compositing, and GLSL ES 1.00 pitfalls/fixes.
- [project-architecture.md](./references/project-architecture.md) — file layout, dual `EffectComposer` post-processing, `?demo=1` hook contract, edge-to-edge aspect framing math, and non-river scene adaptations.

---

## End-to-End Workflow

### 1. Bake Registered Pass Maps from the Reference Photo
Write `scripts/bake_scene_assets.py` (using `PIL`, `numpy`, `scipy.ndimage`) following [shader-and-bake-guide.md](./references/shader-and-bake-guide.md) to emit 5 aligned assets into `public/assets/`:
- `albedo.jpg` (`SRGBColorSpace`), `water_mask.png`, `depth.png`, `normal.png`, `flow_map.png` (all data maps `NoColorSpace`, `flipY = false`).
- Also emit a 2×2 `bake_debug.jpg` (`[Original+Edges+Subjects | Masks RGB | Depth*AO | Flow RG]`).

**Gate 1:** Visually inspect `bake_debug.jpg` with `read_file` before writing or running shaders. Fix any misaligned river edge, boulder/obstacle mask, sandbar seam, or extruded subject first.

### 2. Optional: Add or Edit Subjects Pixel-Locked
When asked to add or edit an object inside an existing scene (e.g., *"add dog near man"*):
1. Edit the **original high-res plate** via the `image-generator` subagent, matching camera angle, low-light rim color, ground reflection, and film grain.
2. Composite **only a feathered elliptical patch** with local ring color matching onto the pristine original plate so 95%+ of pixels stay locked.
3. Extract the new upright silhouette mask strictly from the body bbox (excluding flat ground reflections), exclude it from `water_mask.png`, extrude its proportional height in `depth.png`, and add subtle base contact AO.
4. Visually inspect both `composite_crop.jpg` and the updated `bake_debug.jpg` before rebuilding.

### 3. Build the Vite + TypeScript + Three.js Scene
Follow [project-architecture.md](./references/project-architecture.md):
- `320×320` depth-displaced environment mesh (`terrain.vert/frag.glsl`) with subtle canopy wind sway and riverbed trough depression (`-smoothstep(...) * 0.16`).
- `280×280` real-time fluid mesh (`water.vert/frag.glsl`) using dual-phase flow-map advection with non-water bleed clamping, advected FBM/capillary ripple normals, dynamic foam/swash, localized GGX focal glints, and world-space optical-flow arrows in Mode 4.
- Instanced 3DGS splat layer (`~58k` photo-sampled splats + `SplatLoader.ts` for `.ply`/`.splat` uploads) with `uSplatScale` crossfade (`0.90 → 0.42` dissolves crisp photo surface into individual 3D Gaussian Splats → circular point nodes).
- Dual `EffectComposer` + selective `UnrealBloomPass` (`threshold: 0.85, strength: 0.34`) feeding `composite.frag.glsl` (soft highlight rolloff, `linearToSRGB`, animated 35mm grain, and 1 px split divider). Keep diagnostic passes mathematically ungraded unless `postOnDiagnostic` is enabled.
- Minimal smoked-glass studio HUD: top-left telemetry (`fps`, `ms`, `splats`, source), bottom floating pill bar (`Beauty` | `Normals` | `Point Cloud` | `White Model` | `Motion Vectors` | `Split View`), draggable split handle, collapsible top-right drawer, and global drag-and-drop asset overrides.
- Add `?demo=1` deterministic hook (`window.__PHOTO_3DGS_DEMO__` with `setState` + `renderAt` + `gl.finish()`) and an inline SVG favicon in `index.html`.

### 4. Build & Visually Inspect All 6 Passes
```bash
npm run build
node ~/.gemini/config/skills/photo-3dgs-fluid-demo/scripts/record_demo.mjs \
  --project "$PWD" --inspect [--square | --4x5] --scratch "$SCRATCH_DIR"
```
**Gate 2:** Confirm **`Console errors: 0`** and **`Relevant warnings: 0`**, then inspect all 6 PNGs (`beauty.png`, `normals.png`, `pointcloud.png`, `whitemodel.png`, `motionvectors.png`, `split.png`) with `read_file`:
- Check photorealistic fidelity against the source photo (zero double-gamma washout, crisp focal reflections, zero seam bleed).
- Check `normals.png`, `whitemodel.png`, and `motionvectors.png` for zero terrain poke-through holes or harsh polygon seams.
- Check edge-to-edge framing for the requested aspect ratio (`16:9`, `1:1`, or `4:5`) with zero black corners.
- Fix any issue, rebuild, and re-inspect before recording.

### 5. Record Deterministic Social Demo MP4
```bash
node ~/.gemini/config/skills/photo-3dgs-fluid-demo/scripts/record_demo.mjs \
  --project "$PWD" --record [--square | --4x5] \
  --out "$PWD/demo-x.mp4" --scratch "$SCRATCH_DIR"
```
Default 6-beat 16 s choreography (`30 fps`, H.264 High@4.2, `yuv420p`, `crf 17`, `+faststart`):
1. `0.0–2.8 s`: Fullscreen **Beauty** hero hold
2. `2.8–6.2 s`: **Split View (`Beauty` | `Split Normals`)** wipe sweep
3. `6.2–9.2 s`: **Split View (`Beauty` | `Motion Vectors`)** wipe sweep
4. `9.2–11.4 s`: Fullscreen **White Model (Clay + AO)**
5. `11.4–13.8 s`: **Point Cloud** → `splatScale` (`0.18 → 1.0`) morph into **Beauty**
6. `13.8–16.0 s`: Closing **Beauty** hero hold

### 6. Final Verification
```bash
ffprobe -v error -select_streams v:0 \
  -show_entries stream=codec_name,profile,pix_fmt,width,height,r_frame_rate,duration,bit_rate \
  -show_entries format=size -of default=noprint_wrappers=1 "$OUT_MP4"
```
**Gate 3:** Visually inspect the generated `contact-sheet*.jpg` via `read_file`, confirm `Console errors: 0`, and run `npm run build` cleanly.

---

## Non-Negotiable Invariants
- Never ship unverified shader edits: always run `--inspect` and view the rendered PNGs after GLSL/bake changes.
- Keep `ShaderMaterial` GLSL ES 1.00 compatible (explicit `mat3Transpose`, 3-column `mat3` constructors, no `pow(negative, k)`, `max(x, 0.0001)` before fractional `pow`).
- Keep `advScale` as `float` (not `vec2`) in dual-phase advection, and clamp advected UVs with `water_mask` so static subjects/rocks never smear into fluid.
- Never show black world-plane borders in any aspect ratio; adjust camera `distance`/`polarDelta` per target aspect ratio rather than blindly cropping.
- Never leave temporary Chrome profiles or running Vite preview processes behind (`record_demo.mjs` cleans both up in `finally`).
