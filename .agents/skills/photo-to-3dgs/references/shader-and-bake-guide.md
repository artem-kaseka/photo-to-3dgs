# Shader, Bake & Audio Reference

Technical contracts, multi-element GLSL recipes, and production-tested pitfalls for turning a still photograph into a live Three.js + 3DGS lookdev showcase with synchronized `48 kHz` stereo audio.

---

## 1. Five-Pass Texture Contract (`public/assets/`)

All data textures use **`flipY = false`**, `ClampToEdgeWrapping`, `LinearFilter`, and `generateMipmaps = false`. UV `(0, 0)` maps to top-left `(-W/2, -W/2)` and `(1, 1)` maps to bottom-right `(+W/2, +W/2)` in world XZ.

| File | Resolution | Color Space | Channel Packing |
| :--- | :--- | :--- | :--- |
| `albedo.jpg` | `1024×1024` or native | `THREE.SRGBColorSpace` | RGB photographic plate (decoded sRGB→linear automatically on WebGL2) |
| `water_mask.png` | `1024×1024` RGBA | `THREE.NoColorSpace` | **R**: active fluid/motion mask · **G**: static subjects mask (humans, animals, boats, tents) · **B**: high-energy feature mask (rapids foam, puddles, crest, magenta neon, sunbeam) · **A**: secondary feature mask (flame tongue, smoke veil, lantern glow, cyan neon, dapple) |
| `depth.png` | `1024×1024` RGBA | `THREE.NoColorSpace` | **R**: 3D elevation heightfield `[0..1]` · **G**: baked cavity/contact AO (`>= 0.46`) · **B**: active mask copy · **A**: canopy/secondary sway mask |
| `normal.png` | `1024×1024` RGB | `THREE.NoColorSpace` | World-space normal map `(n * 0.5 + 0.5)` combining DC-bias-removed Marigold normals (`0.62`) + depth gradient (`0.38`), `y >= 0.18` |
| `flow_map.png` | `1024×1024` RGBA | `THREE.NoColorSpace` | **R**: `vx * 0.5 + 0.5` · **G**: `vz * 0.5 + 0.5` · **B**: normalized speed · **A**: normalized turbulence |

### Offline ML Baking Pipeline (`scripts/bake_scene_assets.py`)

Prefer real neural extraction over luminance/Sobel proxies (brightness heuristics invert dark twilight scenes around campfires, lanterns, and glowing pools):

```bash
PYTORCH_ENABLE_MPS_FALLBACK=1 HF_HUB_OFFLINE=1 .venv/bin/python scripts/bake_scene_assets.py
```

1. **Depth Anything V2 Large** (`depth-anything/Depth-Anything-V2-Large-hf`, `local_files_only=True`):
   - Normalize via `[1.0, 99.5]` percentiles.
   - Ensure foreground sits higher than background; suppress bright fire/puddle depth spikes by blending with `ndimage.gaussian_filter(elev_f, 26.0)` inside `fire_core` / puddle masks.
2. **Marigold Normals v1.1 fp16** (`prs-eth/marigold-normals-v1-1`, `variant="fp16"`, `ensemble_size=4`, `num_inference_steps=10`):
   - Subtract active-region mean normal (DC-bias removal) before scaling `mx, mz`, blend with elevation gradient, enforce `y >= 0.18`.
3. **SAM 2.1 Large** (`facebook/sam2.1-hiera-large`, `local_files_only=True`):
   - Segment every grounded subject (person, pet, rowboat, tent) and emergent obstacle (creek/river boulders) using positive + negative point prompts.
   - Apply tight bounding-box guards (e.g. clamp person masks strictly above puddle reflections) and reject leaks if `mean() > 0.025–0.065`.
4. **Analytical Hydraulic Flow with Obstacle Deflection**:
   - Compute smoothed tangent `(tx, ty)` along river/creek centerline waypoints.
   - Repel & deflect around smoothed obstacle masks (`obs = gaussian_filter(boulders, 10..12)`): `vx -= gx * 16.0; vy -= gy * 16.0`.
   - Zero flow on static subjects and dry banks.
5. **Debug Montage (`bake_debug.jpg`)**:
   - Always call `np.ascontiguousarray(cv2.applyColorMap(..., cv2.COLORMAP_INFERNO)[:, :, ::-1])` before `cv2.putText(...)` to avoid non-contiguous stride errors in OpenCV.

---

## 2. Pixel-Locked Subject Editing (`image-generator` → Composite)

When adding/editing an object inside an already-baked photo scene:

1. Edit the **original high-res plate** via `image-generator` matching angle, rim light, ground reflection, and film grain.
2. Resize back to exact `orig_full.size` with `Image.Resampling.LANCZOS`.
3. Blend **only a feathered elliptical patch** with local ring color matching onto the pristine original so 95–98% of pixels stay locked.
4. Extract the new upright silhouette mask strictly inside the body bbox (excluding flat ground reflections), exclude it from active masks, extrude it proportionally in `depth.png`, add soft base contact AO, and inspect `composite_crop.jpg` + `bake_debug.jpg`.

---

## 3. Real-Time Element Shader Recipes

### A. Glassy Dark Flowing Water + Fire Reflections
- Keep twilight rivers dark and glassy (never milky gray): clamp `advScale` around `0.012–0.018`, use sharp sky glints (`pow(..., 92.0) * 0.32`), low Fresnel (`0.07–0.08`), and restrict whitewater foam strictly to high-energy chutes/wakes (`smoothstep(0.60, 0.88, fbm) * chuteMask`).
- Smooth anti-aliased ripples in Modes 1 & 3 (`rFreq = 0.68–0.72`) prevent Nyquist stipple while crisp capillary frequency (`1.28–1.42`) runs in Beauty.
- Add flickering GGX fire reflections off animated water normal `N` using exact `uFirePos` + shared multi-frequency `flk`.

### B. Physically-Based Firelight + Roaring Moving Flames
- **Never paint a flat orange haze circle around a fire.** Compute inverse-square attenuation and normal-facing Lambert bounce multiplying real photo albedo & AO:
  ```glsl
  float flk = 0.55 * sin(uTime * 7.4) + 0.32 * sin(uTime * 14.1 + 1.4) + 0.22 * sin(uTime * 22.3 + 2.7);
  vec3 toFire = uFirePos - vWorldPos;
  float dist = length(toFire);
  float atten = 1.0 / (1.0 + dist * dist * 0.14);
  float ndl = clamp(dot(N, toFire / max(dist, 0.001)) * 0.85 + 0.15, 0.0, 1.0);
  col *= 1.0 + vec3(1.0, 0.48, 0.14) * ndl * atten * clamp(vAO, 0.25, 1.0) * (0.40 + flk * 0.52) * uFireGlow * smoothstep(13.5, 1.4, dist);
  ```
- **Animate the flame silhouette itself** inside a tight chroma-extracted flame mask (`A` channel, dilated slightly upward): keep driftwood logs anchored (`fh = 0`), apply lateral storm-wind `whip` + curl turbulence + dual-phase upward UV advection + tip `lick` notches.
- **Layer 5 additive 3D volumetric flame tongues** (`flamePlume.frag.glsl`) with fast upward-scrolling 4-octave FBM, sharp `smoothstep` licks, and a blackbody gradient (white-gold core → amber body → crimson tips).

### C. Volumetric Fog, Smoke, Steam & Sunbeams
- Use softly feathered quads (`smoothstep(0.0, 0.42, vUv) * (1.0 - smoothstep(0.58, 1.0, vUv))`) so zero rectangular edges ever appear.
- Keep overlapping fog alphas low (`0.06–0.09` per layer) so background water/terrain contrast stays sharp.
- Illuminate fog fragments dynamically by 3D distance to `uFirePos` so cool blue-silver mist glows warm amber when drifting near flames.
- Hide all volumetric layers outside Mode 0 (`uRenderMode != 0`).

### D. Slanted Instanced Rain + Concentric Puddle Rings
- Render falling rain using `InstancedBufferGeometry` slender quads tilted along wind velocity (`dir` + camera-facing `side`), backlit warm near lanterns/fires and cool silver in shadow — never round dots.
- Add 2–3 staggered cellular grids of expanding concentric rings (`cos((r - rad) * 24.0) * exp(-abs(r - rad) * 14.0) * (1.0 - age)`) into `N` so rain dimples live in Beauty, `Split Normals`, and `White Model`.

### E. Electrical Neon Flicker (Audio-Syncable)
- Combine steady hum + deterministic slot-based voltage dips (`step(0.76, hash11(slot + seed * 19.3))`) using separate seeds per neon color (`B` magenta, `A` cyan).
- Tighten puddle chroma masks (`smoothstep(0.46, 0.86, magM)`) so dark wet asphalt stays moody.
- Mirror the exact same `neonFlicker(t, seed)` function in Python audio synthesis so tube buzz crackles on every visual dip.

### F. Circular Pinpoint Sparkles (Snow / Quartz Sand)
- Never use `floor(vWorldPos.xz * k)` alone (creates blocky square cells). Use `fract()` + per-cell jitter + `exp(-dot(d, d) * 32.0)`.

---

## 4. Battle-Tested GLSL ES 1.00 Pitfalls & Fixes

- **No `transpose()` or `mat3(mat4)` constructors**: Write explicit `mat3Transpose` and `mat3(m[0].xyz, m[1].xyz, m[2].xyz)`.
- **No `pow(negative, k)` or `pow(0.0, k)`**: Guard fractional powers with `pow(max(x, 0.0001), k)`.
- **Blue-up `Split Normals` (Mode 1)**: Oblique camera-space normals have a lime-green `+Y` cast. Display `normalize(vec3(N.x * 2.4, N.z * 2.4, max(N.y * 0.62, 0.18))) * 0.5 + 0.5`.
- **Zero terrain/medium z-fighting**:
  - `terrain.vert.glsl`: `displaced.y += h * uHeightScale - smoothstep(0.08, 0.38, mask) * 0.14;`
  - `medium.vert.glsl`: `pos.y += dpS.r * uHeightScale + max(hC, -0.02) + mix(-0.03, 0.09, smoothstep(0.06, 0.36, mask));`
- **No dark shadow pits in `White Model` (Mode 3)**: Clamp AO floor to `>= 0.44`.
- **No double-gamma washout**: Load `albedo.jpg` as `THREE.SRGBColorSpace`, use gentle highlight rolloff, and apply `linearToSRGB` + 35mm grain only on Beauty (unless `postOnDiagnostic` is enabled).

---

## 5. Procedural 48 kHz Stereo Ambient Audio (`scipy` + `ffmpeg`)

Generate seamless 16.0 s stereo soundscapes without stock files:
1. Synthesize `N_OUT + N_XFADE` (`16.0 + 1.5 s` at `48 kHz`) using FFT-shaped pink/brown noise, Butterworth bandpass filters (`sosfiltfilt`), Poisson event trains (wood crackles, rain taps, puddle plinks, bubbles, steam sizzles), and constant-power stereo panning matching visual anchors.
2. Wrap seamlessly via a `1.5 s` equal-power cosine/sine crossfade (`tail * cos + head * sin`).
3. Normalize and encode to `public/assets/ambient.m4a`:
   ```bash
   ffmpeg -y -i raw.wav -af "loudnorm=I=-16:TP=-1.5:LRA=9" \
     -ar 48000 -ac 2 -c:a aac -b:a 192k -t 16.000 public/assets/ambient.m4a
   ```
4. Verify with `volumedetect` (`mean_volume` ~ `-22` to `-17 dB`, `max_volume < -0.1 dB`), then mux losslessly into both MP4s:
   ```bash
   ffmpeg -y -i demo.mp4 -i public/assets/ambient.m4a \
     -map 0:v:0 -map 1:a:0 -c:v copy -c:a copy -shortest -movflags +faststart demo.tmp.mp4 \
     && mv demo.tmp.mp4 demo.mp4
   ```
