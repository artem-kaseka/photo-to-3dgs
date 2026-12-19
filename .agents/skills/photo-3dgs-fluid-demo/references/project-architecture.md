# Project Architecture & Multi-Element Scene Guide

Standard Vite + TypeScript + Three.js architecture for reusable Photo-to-3DGS + Real-Time Multi-Element lookdev showcases.

---

## 1. File Layout

```text
<project>/
├── index.html                           # Includes inline SVG favicon to avoid 404 console noise
├── public/
│   ├── source.jpg                       # 1024x1024 input photo plate
│   └── assets/
│       ├── albedo.jpg                   # Color plate (SRGBColorSpace)
│       ├── water_mask.png               # R=active, G=subjects, B=feature1, A=feature2/flame
│       ├── depth.png                    # R=height, G=AO, B=active, A=swayMask
│       ├── normal.png                   # World-space RGB normals
│       ├── flow_map.png                 # R=vx, G=vz, B=speed, A=turbulence
│       ├── bake_debug.jpg               # 2x2 Gate 1 QA montage
│       └── ambient.m4a                  # Seamless 16 s 48 kHz stereo AAC soundscape
├── scripts/
│   ├── bake_scene_assets.py             # Offline ML baker (DAv2 + Marigold + SAM 2.1)
│   └── synth_audio.py                   # Optional procedural 48 kHz stereo audio synth
└── src/
    ├── main.ts                          # Renderer, dual EffectComposer, ?demo=1 hook, Sound toggle
    ├── types.ts                         # RenderMode (0..4), SceneParams, SplatData
    ├── style.css                        # Minimal smoked-glass studio HUD styling
    ├── scene/
    │   ├── RiverLayout.ts               # WORLD_SIZE=32, HEIGHT_SCALE=5.4, map loader + pixel sampler
    │   ├── SplatLoader.ts               # Binary .splat / .ply parser + 16-bit SplatSorter
    │   ├── SceneTerrain.ts              # 320x320 displaced mesh + 58k 3DGS instanced splats
    │   └── MediumSystem.ts              # 280x280 fluid mesh + Points + volumetric/particle layers
    ├── shaders/
    │   ├── terrain.vert.glsl            # Depth displacement, -0.14 recess, canopy sway
    │   ├── terrain.frag.glsl            # Beauty (+3D firelight/flame whip), Normals, Clay+AO, Static MV
    │   ├── medium.vert.glsl             # Advected swells + safe trough lift
    │   ├── medium.frag.glsl             # Dual-phase flow, ripples/rings, foam, glints, flow arrows
    │   ├── mediumPoints.frag.glsl       # Animated medium points for Mode 2
    │   ├── splat.vert.glsl / .frag.glsl # 3DGS covariance projection + Mode 2 point rendering
    │   ├── fogBank.vert/frag.glsl       # Optional fire-lit drifting river fog (Beauty only)
    │   ├── flamePlume.vert/frag.glsl    # Optional additive 3D dancing flames (Beauty only)
    │   ├── smokePlume.vert/frag.glsl    # Optional curling smoke/steam plumes (Beauty only)
    │   ├── sunbeams.vert/frag.glsl      # Optional diagonal volumetric god-rays (Beauty only)
    │   ├── rainStreaks.vert/frag.glsl   # Optional instanced slanted rain quads (Beauty only)
    │   ├── embers.vert/frag.glsl        # Optional rising sparks/vapor/pollen (Beauty only)
    │   └── composite.vert/frag.glsl     # Split-wipe + rolloff, sRGB, grain, vignette
    └── ui/
        └── InspectorHUD.ts              # Telemetry badge, bottom mode bar, split handle, drawer
```

---

## 2. Render Order Stacking

| `renderOrder` | Layer | Visible In |
| :--- | :--- | :--- |
| `0` | Displaced terrain mesh (`terrain.vert/frag.glsl`) | Modes `0, 1, 3, 4` |
| `1` | Live fluid/medium surface (`medium.vert/frag.glsl`) or `mediumPoints` | Modes `0, 1, 3, 4` (`Points`: Mode `2`) |
| `2` | 58k photo-sampled 3DGS instanced splats (`splat.vert/frag.glsl`) | Mode `2` + Beauty crossfade (`uSplatScale < 0.9`) |
| `3` | Drifting fire-lit fog curtains (`fogBank`) | Mode `0` only |
| `4` | Smoke/steam plumes, 3D flame tongues, sunbeam shafts | Mode `0` only |
| `5` | Rising embers, floating pollen, neon-tinted vapor motes | Mode `0` only |
| `6` | Instanced slanted falling rain streaks (`rainStreaks`) | Mode `0` only |

---

## 3. Dual Post-Processing Pipeline & Audio Toggle (`src/main.ts`)

- Initialize `WebGLRenderer` with `antialias: false`, `toneMapping: THREE.NoToneMapping`, `outputColorSpace: THREE.SRGBColorSpace`, `autoClear: false`, and DPR clamped to `Math.min(window.devicePixelRatio, 2)`.
- Run two `HalfFloatType` `EffectComposer` instances (`cL`, `cR`) with selective `UnrealBloomPass` (`threshold: 0.80–0.89`, `strength: 0.22–0.34`). Only enable bloom & grain on Beauty (or when `postOnDiagnostic` is true).
- In **non-demo mode** (`!isDemo`), append a compact smoked-glass `Sound: Off/On` pill button (`top: 16px; right: 108px;`) playing `./assets/ambient.m4a` looped smoothly at `volume: 0.72` on user click. Keep it absent under `?demo=1` so captures remain clean.

---

## 4. Deterministic `?demo=1` Hook & Recording Flags

Expose `window.__PHOTO_3DGS_DEMO__` only when `?demo=1` is present:

```ts
setState(opts: Partial<SceneParams> & { azimuthDelta?: number; polarDelta?: number; distance?: number }): void
renderAt(elapsedSec: number): { splats: number; width: number; height: number }
```

- Supported `record_demo.mjs` flags:
  - `--inspect`: saves 6 diagnostic PNGs and logs `Console errors` / `Relevant warnings`
  - `--record`: records 6-beat 16 s multi-pass breakdown MP4 + `contact-sheet*.jpg`
  - `--beauty-only --hide-hud`: records pure HUD-free Beauty loop with smooth C1 cosine camera motion
  - `--square` (`1080×1080`), `--4x5` (`1080×1350`), or default `16:9` (`1920×1080`)
  - `--distance-start` / `--distance-end` / `--polar-base`: override framing tightly to avoid black edges

---

## 5. Edge-to-Edge Camera Framing (`WORLD_SIZE = 32`, `fov = 36°`)

- **16:9 (`1920×1080`)**: `d ∈ [20.6, 23.2]`, `polar ≈ 0.25 rad`.
- **1:1 (`1080×1080`)**: `initDist = 43.2` in app, `d ∈ [37.2, 40.5]`, `polarDelta = -0.05`, `azimuthDelta ± 0.07` during capture.
- **4:5 (`1080×1350`)**: `d ∈ [33.8, 36.5]`, `polarDelta = -0.04`.

---

## 6. Multi-Element Scene Adaptation Matrix

| Scene | `R` (Active) | `G` (Static) | `B` (Feature 1) | `A` (Feature 2) | Volumetric / Particle Stack |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **Storm Beacon (4-Element)** | Moving indigo river | Person, hound, rowboat | Boulder wakes & shore foam | Tight bonfire flame column | 6 fire-lit fog banks + 5 flame tongues + 5 smoke ribbons + 1.1k embers + 2.6k slanted rain |
| **Campfire & Creek** | Boulder-deflected stream | Camper, retriever, tent | Whitewater riffle chutes | Inner fire core | 7 smoke ribbons + 1.4k rising embers + 3D flickering firelight |
| **Steam Vents** | Geothermal basin | Hiker, sheepdog | 3 fumarole crater heats | Copper sunset rim | 15 pressurized steam plumes (3×5) + 1.6k vapor motes |
| **Falling Rain** | Wet courtyard & alley | Umbrella figure, tabby cat | Flat mirror puddles | Amber lantern reflection | 3-layer concentric rain rings + 2.6k slanted rain quads |
| **Floating Pollen** | Forest floor breeze | Woman, red fox | Sunbeam corridor | Dappled light caustics | 6 additive sunbeam shafts + 2.4k sunlit pollen/bokeh motes |
| **Neon Reflections** | Wet midnight asphalt | Person, Shiba Inu | Magenta/warm neon pools | Cyan/teal neon pools | Phase-locked neon tube flicker + 1.4k neon-tinted vapor motes |
| **Snow / Grass / Wheat / Dunes** | Rolling drift / swell | Figures, animals, cabin | Sunlit ridges / crests | Warm rim light | Spindrift / quartz sparkles / falling snow / chimney smoke |
