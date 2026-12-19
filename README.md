<div align="center">

# photo-3dgs-fluid-demo

**An Agent Skill for Google Antigravity**

Attach a photo (or describe a scene) and Antigravity extracts real 3D geometry, writes custom Three.js WebGL2 + 3DGS element shaders, verifies every pass visually, synthesizes `48 kHz` stereo audio, and exports deterministic MP4 loops.

![Google Antigravity](https://img.shields.io/badge/Google%20Antigravity-Agent%20Skill-1a73e8?style=flat-square)
![Format](https://img.shields.io/badge/Format-SKILL.md%20(Progressive%20Disclosure)-111827?style=flat-square)
![Engine](https://img.shields.io/badge/Engine-Three.js%20WebGL2%20%2B%203DGS-0f766e?style=flat-square)
![3D Bake](https://img.shields.io/badge/3D%20Bake-DAv2%20%2B%20Marigold%20%2B%20SAM%202.1-1d4ed8?style=flat-square)
![Audio](https://img.shields.io/badge/Audio-48%20kHz%20Stereo%20AAC-7c2d12?style=flat-square)

<br />

[Showcase](#showcase) · [Install in Antigravity](#install-in-google-antigravity) · [Usage & Prompts](#using-the-skill-in-antigravity) · [How Antigravity Runs It](#how-antigravity-runs-this-skill) · [Diagnostic Passes](#3-the-5-diagnostic-lookdev-passes-gate-2) · [Skill Anatomy](#skill-anatomy)

</div>

---

## Showcase

All 6 scenes below were built end-to-end by Google Antigravity using this skill, each from a single still image.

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

## Install in Google Antigravity

### Global install (Recommended: all Antigravity workspaces)

Clone this repository and copy the skill into Antigravity's global skills directory (`~/.gemini/config/skills/`):

```bash
git clone https://github.com/artem-kaseka/photo-3dgs-fluid-demo.git
cd photo-3dgs-fluid-demo
mkdir -p ~/.gemini/config/skills
cp -R .agents/skills/photo-3dgs-fluid-demo ~/.gemini/config/skills/
```

Or run the bundled installer, which writes real directory copies (avoiding cross-workspace symlink blocks in Antigravity) into `~/.gemini/config/skills/`, `~/.agents/skills/`, and other detected local agent skill directories:

```bash
./.agents/skills/photo-3dgs-fluid-demo/scripts/install_global.sh
```

### Workspace install (Project-scoped, shareable in Git)

Copy the skill folder into any project's `.agents/skills/` directory. Antigravity discovers workspace skills automatically by walking from your current working directory up to the repository root:

```bash
mkdir -p /path/to/your-project/.agents/skills
cp -R .agents/skills/photo-3dgs-fluid-demo /path/to/your-project/.agents/skills/
```

### Via `npx skills` CLI

```bash
npx skills add artem-kaseka/photo-3dgs-fluid-demo -s photo-3dgs-fluid-demo -g
```

### Local runtime prerequisites

- **Node.js 18+** (Vite + TypeScript + Three.js build and capture script)
- **Python 3.10+** with PyTorch (Apple MPS or CUDA), `transformers`, `diffusers`, `scipy`, and OpenCV
- **Google Chrome** (headless WebGL2 capture via CDP)
- **`ffmpeg`** (`H.264` MP4 encoding, `loudnorm`, and `AAC` audio muxing)

---

## Using the Skill in Antigravity

This skill uses Antigravity's **progressive disclosure**: at idle, Antigravity keeps only the `name` and `description` from `SKILL.md` in context. When a prompt matches, it activates `SKILL.md` and loads files from `references/` and `scripts/` only when needed.

### Example prompts

- **Animate an attached photo:** *"Use `photo-3dgs-fluid-demo` to turn this river photo into an interactive 3DGS scene and record a 1:1 demo."*
- **Generate and animate from scratch** (invokes Antigravity's `image-generator` subagent): *"Generate a twilight campfire beside a mountain creek and build a 3DGS demo with stereo ambient audio."*
- **Multi-element combo:** *"Build a 3DGS scene combining flowing water, roaring fire, fire-lit fog, and slanted rain."*
- **Pixel-locked photo edit:** *"Add a dog standing beside the hiker pixel-locked, re-bake the maps, and re-record."*

---

## How Antigravity Runs This Skill

```mermaid
flowchart LR
    A["Photo or Prompt\n(source.jpg / image-generator)"] --> B["Offline ML Bake\nDAv2 + Marigold + SAM 2.1"]
    B --> G1{"Gate 1\nbake_debug.jpg"}
    G1 -->|Verified| C["Three.js WebGL2 Engine\n320x320 Terrain + 58k 3DGS + Shaders"]
    C --> G2{"Gate 2\n6 Pass PNGs + 0 Errors"}
    G2 -->|Verified| D["Headless Chrome + ffmpeg\n16s MP4 (Multi-Pass & Clean)"]
    E["Procedural Audio\nscipy + loudnorm"] --> D
    D --> G3{"Gate 3\nContact Sheets + ffprobe"}
```

### 1. Offline Neural 3D Bake (Gate 1)

Luminance or Sobel edge heuristics fail on dark twilight scenes: a bright campfire or neon puddle turns into a protruding mountain spike. Antigravity writes and runs `scripts/bake_scene_assets.py` locally on Apple MPS or CUDA to produce 5 pixel-registered maps in `public/assets/`:

| Model | Role | Output |
| :--- | :--- | :--- |
| **Depth Anything V2 Large** | Estimates 3D scene relief | `depth.png` (heightfield, contact AO, sway mask), with bright-flame spikes smoothed back down |
| **Marigold Normals v1.1 (fp16)** | Captures fine tilted surface normals | `normal.png` (DC-bias removed and blended with elevation gradients) |
| **SAM 2.1 Large** | Masks static subjects & obstacles | `water_mask.png` (`R` active fluid, `G` static people/animals/boats/tents, `B` foam/puddles/features, `A` flame tongue/secondary glow) |

It also emits `albedo.jpg` and an analytical 2D velocity field (`flow_map.png`) that follows river centerlines and deflects around every SAM-masked boulder. **Gate 1:** Antigravity inspects the 2×2 `bake_debug.jpg` montage visually with `read_file` before writing or running shaders.

### 2. Composable WebGL2 + 3DGS Element Shaders

The scene renders as stacked GPU layers inside `SceneTerrain.ts` and `MediumSystem.ts`:

- **Terrain & Physical Firelight (`renderOrder 0`)**: A `320×320` displaced mesh recessed beneath open water (`-0.14`) to prevent z-fighting. Near fires, a 3D inverse-square flickering point light multiplies the real photo albedo and AO so rocks, bark, coats, and boats catch warm bounce light with deep shadows and zero flat orange haze. For roaring flames, a tight chroma-extracted mask drives dual-phase upward advection, wind whip, and dancing tip notches while keeping logs anchored.
- **Flowing Water & Rain Rings (`renderOrder 1`)**: A `280×280` live surface mesh runs dual-phase flow-map UV advection (`phase0 = fract(t)`, `phase1 = fract(t + 0.5)`) clamped strictly by the water mask so rocks and shorelines never smear. On rainy scenes, staggered cellular grids generate expanding concentric raindrop splash rings directly in the water normal `N`. GGX specular glints reflect fires, lanterns, and twilight sky off the moving ripples.
- **3D Gaussian Splats (`renderOrder 2`)**: 58k photo-sampled instanced anisotropic 3DGS ellipsoids (`SplatLoader.ts` also loads custom `.ply` / `.splat` uploads) with covariance projection and smooth `uSplatScale` crossfade from sharp photography into individual splats and raw point nodes.
- **Volumetrics & Particles (`renderOrder 3..6`, Beauty only)**: Softly feathered drifting fog curtains lit warm amber near fires, curling smoke and fumarole steam plumes, additive 3D FBM flame tongues, diagonal forest sunbeams, rising glowing embers, sunlit bokeh pollen, and `InstancedBufferGeometry` slanted rain streak quads. All volumetric overlays hide cleanly outside Beauty mode so diagnostic passes remain exact.

### 3. The 5 Diagnostic Lookdev Passes (Gate 2)

<p align="center">
  <img src="docs/assets/storm-beacon-multipass.gif" width="420" alt="Storm Beacon 5-pass wipe animation" />
</p>

After `npm run build`, Antigravity runs `record_demo.mjs --inspect` and inspects all 6 diagnostic PNGs visually while checking for `Console errors: 0`:

| Key | Pass | What It Reveals |
| :--- | :--- | :--- |
| `1` | **Beauty** | Full composite: photo/3DGS relief, live elements, selective `UnrealBloomPass`, gentle highlight rolloff, sRGB output, and subtle 35mm grain |
| `2` | **Split Normals** | Live world-space normals encoded in blue-up tangent space (no oblique lime-green cast), exposing ripples, raindrop rings, boulder edges, and subject volume |
| `3` | **Point Cloud** | Raw depth-attenuated 3D centers showing point density, silhouette separation, and live surface displacement |
| `4` | **White Model** | Matte clay shading + AO (floor `>= 0.44`) with all color stripped so wave relief, craters, puddle rings, and z-fighting bugs stand out instantly |
| `5` | **Motion Vectors** | RG-encoded 2D velocity + animated world-space arrows (`sdSeg`) confirming current direction, boulder deflection, and zero bleed onto static subjects |

Drag the **Split View** handle in the web app to compare Beauty directly against any technical pass in real time.

<details>
<summary>High-res 6-frame pass breakdown sheet</summary>

![Storm Beacon multi-pass breakdown](docs/assets/multipass-breakdown.jpg)

</details>

### 4. Deterministic Capture & Spatial `48 kHz` Stereo Audio (Gate 3)

- **Frame-by-frame WebGL2 capture (`scripts/record_demo.mjs`)**: Serves `dist/` via Vite preview, launches headless Chrome on Metal/ANGLE WebGL2, calls `window.__PHOTO_3DGS_DEMO__.renderAt(t)` with `gl.finish()` for every frame, pipes raw frames into `ffmpeg` (`H.264 High@4.2`, `yuv420p`, `crf 17`, `+faststart`), and writes a 3×2 `contact-sheet*.jpg`.
- **Two exports per scene**: A 6-beat 16 s multi-pass breakdown (`--record`) and a HUD-free beauty loop (`--record --beauty-only --hide-hud`) with smooth cosine camera motion.
- **Procedural `48 kHz` stereo sound (`scripts/synth_audio.py`)**: Synthesizes seamless 16 s equal-power looped ambience matching each visual element (panned rushing water, crackling fire + rain-on-coals sizzle, fumarole steam jets, umbrella patter, woodland songbirds, or neon buzz phase-locked to the shader's `neonFlicker()`), normalized with `ffmpeg loudnorm` (`I=-16, TP=-1.5`) and muxed losslessly into both MP4s (`192 kbps` AAC stereo). Interactive apps include a compact `Sound: Off/On` pill button hidden automatically under `?demo=1`.

#### `record_demo.mjs` CLI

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

## Skill Anatomy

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
    ├── SKILL.md                             # Main runbook, 3 gates & invariants
    ├── references/
    │   ├── project-architecture.md          # File layout, renderOrder, adaptation matrix
    │   └── shader-and-bake-guide.md         # ML baking, element shaders, audio & GLSL fixes
    └── scripts/
        ├── record_demo.mjs                  # Deterministic Chrome + CDP + ffmpeg CLI
        └── install_global.sh                # Installs skill copies across local agents
```

### How Antigravity loads each file

| File | When Loaded | Role |
| :--- | :--- | :--- |
| `SKILL.md` frontmatter (`name`, `description`) | Always indexed | Tells Antigravity when to activate the skill |
| `SKILL.md` body | On skill activation | 6-step runbook, Gates 1 to 3, and non-negotiable invariants |
| `references/project-architecture.md` | On demand | File layout, `renderOrder 0..6` stacking, dual `EffectComposer`, `?demo=1` hook contract |
| `references/shader-and-bake-guide.md` | On demand | ML baking recipes, element GLSL shaders, stereo audio synthesis, ES 1.00 fixes |
| `scripts/record_demo.mjs` | Gates 2 & 3 | Headless Chrome WebGL2 inspection and deterministic MP4 capture |
| `scripts/install_global.sh` | Once on install | Copies real directories into `~/.gemini/config/skills/` and other local agent dirs |
