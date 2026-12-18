# photo-3dgs-fluid-demo

Agent skill for turning any still photograph into an interactive Vite + TypeScript + Three.js (WebGL2) 3D Gaussian Splatting and real-time GLSL fluid showcase, complete with 5 live diagnostic render passes (Beauty, Split Normals, Point Cloud, White Model Clay/AO, Motion Vectors), a draggable split-screen wipe, pixel-locked photo edits via `image-generator`, and deterministic headless Chrome + `ffmpeg` MP4 recording (`16:9` `1920×1080`, `1:1` `1080×1080`, `4:5` `1080×1350`).

## Structure

- `.agents/skills/photo-3dgs-fluid-demo/SKILL.md` — 6-step runbook, visual inspection gates, and WebGL/GLSL invariants
- `.agents/skills/photo-3dgs-fluid-demo/scripts/record_demo.mjs` — Vite preview + headless Chrome (Metal/ANGLE WebGL2) CDP + `ffmpeg` capture CLI (`--inspect`, `--record`, `--square`, `--4x5`)
- `.agents/skills/photo-3dgs-fluid-demo/scripts/install_global.sh` — installs real copies into global agent skill directories
- `.agents/skills/photo-3dgs-fluid-demo/references/shader-and-bake-guide.md` — 5-pass texture contract, dipole flow baking blueprint, pixel-locked compositing recipe, and GLSL ES 1.00 fixes
- `.agents/skills/photo-3dgs-fluid-demo/references/project-architecture.md` — file layout, dual `EffectComposer` post-processing, `?demo=1` hook contract, camera framing math, and non-river scene adaptations

## Install globally

Run the bundled installer after cloning or pulling updates:

```bash
./.agents/skills/photo-3dgs-fluid-demo/scripts/install_global.sh
```

This copies `photo-3dgs-fluid-demo` into `~/.agents/skills`, `~/.gemini/config/skills`, `~/.claude/skills`, `~/.codex/skills`, `~/.pi/agent/skills`, plus any other installed agent directories (`~/.gemini/skills`, `~/.gemini/antigravity/skills`, `~/.config/opencode/skills`, `~/.cursor/skills`, `~/.grok/skills`, `~/.hermes/skills`, `~/.kiro/skills`, `~/.windsurf/skills`).
