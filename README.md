# photo-3dgs-fluid-demo

Turn any single still photograph into a 60 fps interactive **3D Gaussian Splatting + Three.js (WebGL2)** showcase with living elements (water, fire, smoke, steam, fog, rain, snow, pollen, wind waves, neon reflections), 5 live diagnostic lookdev passes, deterministic MP4 exports, and spatial `48 kHz` stereo sound.

![Three.js](https://img.shields.io/badge/Three.js-WebGL2%20%2B%20GLSL-111827?style=flat-square)
![ML Extraction](https://img.shields.io/badge/3D%20Bake-DAv2%20%2B%20Marigold%20%2B%20SAM%202.1-0f766e?style=flat-square)
![Capture](https://img.shields.io/badge/Capture-Headless%20Chrome%20%2B%20ffmpeg-1d4ed8?style=flat-square)
![Audio](https://img.shields.io/badge/Audio-48%20kHz%20Stereo%20AAC-7c2d12?style=flat-square)

<table>
  <tr>
    <td align="center" width="33%">
      <img src="docs/assets/storm-beacon.gif" width="100%" alt="Storm Beacon animated loop" /><br />
      <b>Storm Beacon</b><br />
      <sub>Water + roaring fire + fire-lit fog + rain</sub>
    </td>
    <td align="center" width="33%">
      <img src="docs/assets/campfire-creek.gif" width="100%" alt="Campfire and Creek animated loop" /><br />
      <b>Campfire &amp; Creek</b><br />
      <sub>Flowing creek + 3D flickering firelight + smoke</sub>
    </td>
    <td align="center" width="33%">
      <img src="docs/assets/steam-vents.gif" width="100%" alt="Steam Vents animated loop" /><br />
      <b>Steam Vents</b><br />
      <sub>3 fumarole plumes + mist + drifting vapor</sub>
    </td>
  </tr>
  <tr>
    <td align="center" width="33%">
      <img src="docs/assets/falling-rain.gif" width="100%" alt="Falling Rain animated loop" /><br />
      <b>Falling Rain</b><br />
      <sub>Slanted rain streaks + concentric puddle rings</sub>
    </td>
    <td align="center" width="33%">
      <img src="docs/assets/floating-pollen.gif" width="100%" alt="Floating Pollen animated loop" /><br />
      <b>Floating Pollen</b><br />
      <sub>Volumetric sunbeams + 2,400 bokeh motes</sub>
    </td>
    <td align="center" width="33%">
      <img src="docs/assets/neon-reflections.gif" width="100%" alt="Neon Reflections animated loop" /><br />
      <b>Neon Reflections</b><br />
      <sub>Phase-locked magenta/cyan puddle flicker</sub>
    </td>
  </tr>
</table>

---

## What It Builds

From one high-angle photograph (your upload or generated with an image model), the skill builds a self-contained **Vite + TypeScript + Three.js** app with:

- **Real-time 3D relief & 58k 3DGS splats** built from neural depth, normal, and segmentation maps (plus `.ply` / `.splat` drag-and-drop override).
- **Composable element shaders**: moving rivers and creeks around boulders, roaring animated flames with physical 3D bounce light, fire-lit drifting fog, pressurized steam vents, volumetric sunbeams, slanted falling rain with expanding puddle rings, floating bokeh pollen, snow spindrift, and flickering neon reflections.
- **5 live diagnostic passes + draggable split-screen wipe**: switch instantly between `Beauty`, `Split Normals`, `Point Cloud`, `White Model (Clay + AO)`, and `Motion Vectors`.
- **Deterministic MP4 exports** (`16:9` `1920×1080`, `1:1` `1080×1080`, or `4:5` `1080×1350`) in both multi-pass breakdown and clean HUD-free beauty-loop variants.
- **Spatial `48 kHz` stereo ambient audio** synthesized procedurally in Python (`scipy` + `ffmpeg loudnorm`) and wired into both the MP4s and an interactive `Sound: Off/On` toggle in the web app.

---

## How It Works

```mermaid
flowchart LR
    A["Still Photo\n(source.jpg)"] --> B["Offline ML Bake\nDAv2 + Marigold + SAM 2.1"]
    B --> C["5 Registered Maps\nalbedo / mask / depth / normal / flow"]
    C --> D["Three.js WebGL2 Engine\n320x320 Terrain + 58k 3DGS + Element Shaders"]
    D --> E["Dual EffectComposer\n5 Passes + Split Wipe"]
    E --> F["Headless Chrome + ffmpeg\n16s MP4 (Multi-Pass & Clean)"]
    G["Procedural Audio\nscipy + loudnorm"] --> F
```

### 1. Neural 3D Extraction (No Brightness Hacks)

Simple luminance or Sobel edge proxies break on dark twilight scenes: a glowing campfire or bright neon puddle reads as a giant mountain spike. This skill extracts real geometry offline in Python on Apple MPS or CUDA (`scripts/bake_scene_assets.py`):

| Model | Role | Output |
| :--- | :--- | :--- |
| **Depth Anything V2 Large** | Estimates 3D scene relief | `depth.png` (heightfield, contact AO, sway mask), with bright-flame spikes smoothed back down |
| **Marigold Normals v1.1 (fp16)** | Captures fine tilted surface normals | `normal.png` (DC-bias removed and blended with elevation gradients) |
| **SAM 2.1 Large** | Masks static subjects & obstacles | `water_mask.png` (`R` active fluid, `G` static people/animals/boats/tents, `B` foam/puddles/features, `A` flame tongue/secondary glow) |

It also computes an analytical 2D velocity field (`flow_map.png`) that follows river centerlines and deflects around every SAM-masked boulder. A 2×2 `bake_debug.jpg` montage is visually verified (**Gate 1**) before writing any shaders.

### 2. Real-Time Element Shaders

The scene runs as stacked GPU layers inside `MediumSystem.ts` and `SceneTerrain.ts`:

- **Terrain & Physical Firelight (`renderOrder 0`)**: A `320×320` displaced mesh recessed beneath open water (`-0.14`) to eliminate z-fighting. Around fires, a 3D inverse-square flickering point light multiplies the real photo albedo and AO so rocks, bark, coats, and boats catch warm bounce light with deep shadows and zero flat orange haze. For roaring flames, a tight chroma-extracted flame mask drives dual-phase upward advection, lateral storm-wind whip, and dancing tip notches while keeping logs anchored.
- **Flowing Water & Rain Rings (`renderOrder 1`)**: A `280×280` live surface mesh runs dual-phase flow-map UV advection (`phase0 = fract(t)`, `phase1 = fract(t + 0.5)`) clamped strictly by the water mask so rocks and shorelines never smear. On rainy scenes, staggered cellular grids generate expanding concentric raindrop splash rings directly in the water normal `N`. GGX specular glints reflect fires, lanterns, and twilight sky off the moving ripples.
- **3D Gaussian Splats (`renderOrder 2`)**: 58k photo-sampled instanced anisotropic 3DGS ellipsoids (`SplatLoader.ts` also loads custom `.ply` / `.splat` files) with covariance projection and smooth `uSplatScale` crossfade from sharp photography into individual splats and raw point nodes.
- **Volumetrics & Particles (`renderOrder 3..6`, Beauty only)**: Softly feathered drifting fog curtains that illuminate warm amber near fires, curling smoke and fumarole steam plumes, additive 3D FBM flame tongues, diagonal forest sunbeams, rising glowing embers, sunlit bokeh pollen, and `InstancedBufferGeometry` slanted rain streak quads backlit warm near light sources. All volumetric layers hide cleanly outside Beauty mode so diagnostic passes remain exact.

### 3. The 5 Diagnostic Lookdev Passes

<p align="center">
  <img src="docs/assets/storm-beacon-multipass.gif" width="420" alt="Storm Beacon 5-pass wipe animation" />
</p>

These passes are real engineering gates (**Gate 2**), not just visual effects:

| Key | Pass | What It Reveals |
| :--- | :--- | :--- |
| `1` | **Beauty** | Full composite: photo/3DGS relief, live elements, selective `UnrealBloomPass`, gentle highlight rolloff, sRGB output, and subtle 35mm grain |
| `2` | **Split Normals** | Live world-space normals encoded in blue-up tangent space (no oblique lime-green cast), exposing ripples, raindrop rings, boulder edges, and subject volume |
| `3` | **Point Cloud** | Raw depth-attenuated 3D centers showing point density, silhouette separation, and live surface displacement |
| `4` | **White Model** | Matte clay shading + AO (floor `>= 0.44`) with all color stripped so wave relief, craters, puddle rings, and z-fighting bugs stand out instantly |
| `5` | **Motion Vectors** | RG-encoded 2D velocity + animated world-space arrows (`sdSeg`) confirming current direction, boulder deflection, and zero bleed onto static subjects |

Drag the **Split View** handle to compare Beauty directly against any technical pass in real time.

<details>
<summary>High-res 6-frame pass breakdown sheet</summary>

![Storm Beacon multi-pass breakdown](docs/assets/multipass-breakdown.jpg)

</details>

### 4. Deterministic Capture & Spatial Stereo Sound

- **Frame-by-frame WebGL2 capture (`scripts/record_demo.mjs`)**: Serves the built `dist/` bundle via Vite preview, launches headless Chrome on Metal/ANGLE WebGL2, calls `window.__PHOTO_3DGS_DEMO__.renderAt(t)` with `gl.finish()` for every frame, pipes raw frames into `ffmpeg` (`H.264 High@4.2`, `yuv420p`, `crf 17`, `+faststart`), and writes a 3×2 `contact-sheet*.jpg` (**Gate 3**).
- **Two exports per scene**: A 6-beat 16 s multi-pass breakdown (`--record`) and a HUD-free beauty loop (`--record --beauty-only --hide-hud`) with smooth cosine camera motion.
- **Procedural `48 kHz` stereo sound (`scripts/synth_audio.py`)**: Synthesizes seamless 16 s equal-power looped ambience matching each visual element (panned rushing water, crackling fire + rain-on-coals sizzle, fumarole steam jets, umbrella patter, woodland songbirds, or neon buzz phase-locked to the shader's `neonFlicker()`), normalized with `ffmpeg loudnorm` (`I=-16, TP=-1.5`) and muxed losslessly into both MP4s (`192 kbps` AAC stereo). Interactive apps include a compact `Sound: Off/On` pill button hidden automatically under `?demo=1`.

---

## Install Globally

Clone this repository and run the bundled installer:

```bash
./.agents/skills/photo-3dgs-fluid-demo/scripts/install_global.sh
```

This copies real directories (no cross-workspace symlinks) into `~/.agents/skills`, `~/.gemini/config/skills`, `~/.claude/skills`, `~/.codex/skills`, `~/.pi/agent/skills`, and any other detected agent skill directory on your machine.

---

## Usage

### Example Prompts
- *"Use photo-3dgs-fluid-demo to animate this river photo and record a 1:1 demo."*
- *"Build a 3DGS scene combining water, fire, fog, and rain with stereo ambient audio."*
- *"Add a dog standing beside the hiker pixel-locked, re-bake the maps, and re-record."*

### `record_demo.mjs` CLI

```bash
# Gate 2: capture 6 diagnostic PNGs + report console/WebGL errors
node ~/.gemini/config/skills/photo-3dgs-fluid-demo/scripts/record_demo.mjs \
  --project "$PWD" --inspect --square --scratch "$SCRATCH_DIR"

# Gate 3a: 16s multi-pass breakdown MP4 (1080x1080)
node ~/.gemini/config/skills/photo-3dgs-fluid-demo/scripts/record_demo.mjs \
  --project "$PWD" --record --square --out "$PWD/demo-x-1x1.mp4" --scratch "$SCRATCH_DIR"

# Gate 3b: 16s HUD-free beauty loop MP4 (1080x1080)
node ~/.gemini/config/skills/photo-3dgs-fluid-demo/scripts/record_demo.mjs \
  --project "$PWD" --record --square --beauty-only --hide-hud \
  --out "$PWD/demo-x-1x1-clean.mp4" --scratch "$SCRATCH_DIR"
```

Supported framing flags: default `16:9` (`1920×1080`), `--square` (`1080×1080`), and `--4x5` (`1080×1350`).

---

## Repository Structure

```text
photo-3dgs-fluid-demo/
├── README.md
├── docs/assets/
│   ├── storm-beacon.gif                     # Water + fire + fog + rain loop
│   ├── campfire-creek.gif                   # Creek + flickering firelight loop
│   ├── steam-vents.gif                      # Fumarole plumes + mist loop
│   ├── falling-rain.gif                     # Rain streaks + puddle rings loop
│   ├── floating-pollen.gif                  # Sunbeams + bokeh motes loop
│   ├── neon-reflections.gif                 # Flickering neon puddle loop
│   ├── storm-beacon-multipass.gif           # Animated 5-pass wipe demo
│   └── multipass-breakdown.jpg              # High-res 3x2 diagnostic sheet
└── .agents/skills/photo-3dgs-fluid-demo/
    ├── SKILL.md                             # End-to-end runbook, gates & invariants
    ├── references/
    │   ├── project-architecture.md          # File layout, renderOrder, adaptation matrix
    │   └── shader-and-bake-guide.md         # ML baking, element shaders, audio & GLSL fixes
    └── scripts/
        ├── record_demo.mjs                  # Deterministic Chrome + CDP + ffmpeg CLI
        └── install_global.sh                # Installs skill copies across local agents
```
