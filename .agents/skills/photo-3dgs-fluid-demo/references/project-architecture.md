# Project Architecture & Scene Adaptation Guide

Standard Vite + TypeScript + Three.js architecture for reusable Photo-to-3DGS + Real-Time Fluid lookdev showcases.

---

## 1. File Layout

```text
<project>/
├── index.html                        # Includes inline SVG favicon to avoid 404 console noise
├── public/assets/
│   ├── albedo.jpg                    # Original (or locally edited) photographic plate
│   ├── water_mask.png                # R=fluid, G=shore/transition, B=foam/highlights, A=reflection
│   ├── depth.png                     # R=height, G=AO, B=fluidDepth, A=swayMask
│   ├── normal.png                    # World-space RGB normals
│   └── flow_map.png                  # R=vx, G=vz, B=speed, A=turbulence
├── scripts/
│   └── bake_scene_assets.py          # Photo -> registered pass maps + bake_debug.jpg
└── src/
    ├── main.ts                       # Renderer, camera, dual EffectComposer, ?demo=1 hook
    ├── types.ts                      # RenderMode (0..4), SceneParams, SplatData
    ├── style.css                     # Minimal smoked-glass studio HUD styling
    ├── scene/
    │   ├── RiverLayout.ts            # WORLD_SIZE, loadBundledSceneMaps() + pixel sampler
    │   ├── SplatLoader.ts            # Binary .splat & binary/ASCII .ply parser + 16-bit SplatSorter
    │   ├── JungleTerrainAndSplats.ts # 320x320 displaced mesh + 58k photo-sampled 3DGS instanced splats
    │   └── RiverWaterSystem.ts       # 280x280 live fluid mesh + water THREE.Points + valley mist planes
    ├── shaders/
    │   ├── terrain.vert.glsl         # Depth displacement, riverbed drop, canopy wind sway
    │   ├── terrain.frag.glsl         # Modes 0 (photo + wet sheen), 1 (normals), 3 (clay+AO), 4 (static MV)
    │   ├── water.vert.glsl           # Advected wave swells + safe trough clearance
    │   ├── water.frag.glsl           # Dual-phase advection, ripples, foam, GGX glints, flow arrows
    │   ├── waterPoints.frag.glsl     # Animated water point sprites for Mode 2 (Point Cloud)
    │   ├── splat.vert.glsl           # 3DGS covariance projection + point-cloud mode sprite sizing
    │   ├── splat.frag.glsl           # Gaussian falloff, lifted LiDAR colors, diagnostic modes
    │   ├── mist.vert.glsl / .frag.glsl # Subtle FBM drifting valley mist/fog/steam (Beauty only)
    │   └── composite.vert.glsl / .frag.glsl # Split-wipe + per-side rolloff, sRGB, grain, vignette
    └── ui/
        └── InspectorHUD.ts           # Telemetry badge, bottom pill bar, split handle, collapsible drawer
```

---

## 2. Dual Post-Processing Pipeline (`src/main.ts`)

- Initialize `WebGLRenderer` with `antialias: false`, `toneMapping: THREE.NoToneMapping`, `outputColorSpace: THREE.SRGBColorSpace`, `autoClear: false`, and DPR clamped to `Math.min(window.devicePixelRatio, 2)`.
- Create two `EffectComposer` instances (`composerLeft`, `composerRight`), each backed by a `HalfFloatType` `WebGLRenderTarget` (`samples: renderer.capabilities.isWebGL2 ? 4 : 0`, `renderToScreen = false`) with a `RenderPass` and selective `UnrealBloomPass` (`strength: 0.34, radius: 0.45, threshold: 0.85`).
- In single-view mode, run **only** `composerLeft`; in Split View, render `leftMode` and `rightMode` independently with bloom enabled per side only for Beauty (or when `postOnDiagnostic` is toggled on).
- Composite both `readBuffer.texture`s to screen through `composite.frag.glsl` with a crisp 1 px divider at `uSplitPos`.

---

## 3. Deterministic `?demo=1` Hook Contract

Expose `window.__PHOTO_3DGS_DEMO__` (the capture script also auto-detects `__PRIMEVAL_DEMO__`) only when `new URLSearchParams(window.location.search).has('demo')`:

```ts
setState(opts: Partial<SceneParams> & { azimuthDelta?: number; polarDelta?: number; distance?: number }): void
renderAt(elapsedSec: number): { splats: number; width: number; height: number }
```

- Pause automatic `requestAnimationFrame` in `?demo=1` mode.
- Update HUD state via `hud.syncModeUI()`, keep telemetry clean (`60 fps`, `16.6 ms`, live splat count), call `renderFrame(elapsedSec, false)`, and end with `renderer.getContext().finish()` so `Page.captureScreenshot` reads the exact completed frame.
- Always save and restore `camera.position` / `camera.quaternion` around breathing drift and mouse parallax so `OrbitControls` never drifts or fights user input.

---

## 4. Edge-to-Edge Camera Framing Math (`WORLD_SIZE = 32`, `fov = 36°`)

Never reveal black plane borders during orbit or breathing drift:

- `tan(fov / 2) = tan(18°) = 0.3249`
- **16:9 (`1920×1080`)**: Horizontal half-extent at distance `d` is `d * 0.3249 * 1.778 = 0.578 * d`. Use `d ∈ [20.6, 23.2]`, `polar ≈ 0.25 rad` (`camera ≈ (0.2, 23.8, 6.2)`, `target ≈ (0, 0.85, 0.6)`).
- **1:1 (`1080×1080`)**: Both half-extents are `0.3249 * d`. For full square plate fill without edges, use `d ∈ [37.2, 40.5]`, `polarDelta = -0.05` (with gentle `azimuthDelta ± 0.07`).
- **4:5 (`1080×1350`)**: Vertical half-extent is `0.3249 * d`. Use `d ∈ [33.8, 36.5]`, `polarDelta = -0.04`.

---

## 5. Adapting to Different Photo Scenes

Swap the semantic meaning of the 4 `water_mask.png` channels and `mist.frag.glsl` without rewriting the engine:

| Scene Type | Fluid Mask (`R`) & Flow | `B` (High-Energy) | `A` (Focal Glow) | Atmosphere Layer |
| :--- | :--- | :--- | :--- | :--- |
| **Jungle river / rapids** | Curved diagonal river + boulder dipoles | Whitewater rapids lace | Coral-pink sunset glint | Valley evening mist |
| **Ocean surf / shoreline** | Incoming wave bands perpendicular to beach | Breaking crest foam | Horizon sun path | Sea spray haze |
| **Waterfall / canyon** | Vertical cliff descent + pool radial outflow | Plunge-pool mist/foam | Backlit rainbow/sun shaft | Rising waterfall spray |
| **Rainy neon street** | Wet asphalt puddles & gutters | Rain ripple rings | Neon signage reflections | Falling rain streaks / steam |
| **Lava / volcanic flow** | Down-slope fissure channels | Bright crust cracks | Incandescent magma glow | Heat shimmer + ember smoke |
| **Misty mountain / clouds** | Moving valley cloud sea | Ridge spillover crests | Alpine golden hour glow | Multi-altitude fog |
| **Wind-swept field / snow** | Directional wind waves over grass/dunes | Drifting snow/pollen | Rim-lit sun patches | Low dust / spindrift |
