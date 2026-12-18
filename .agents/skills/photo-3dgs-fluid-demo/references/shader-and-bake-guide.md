# Shader & Bake Reference

Technical contracts and field-tested pitfalls for baking pixel-registered pass maps from a still photograph and driving real-time fluid + 3DGS GLSL shaders in Three.js (`ShaderMaterial`, GLSL ES 1.00 compatible).

---

## 1. Five-Pass Texture Contract (`public/assets/`)

All textures use **`flipY = false`**, `ClampToEdgeWrapping`, `LinearFilter`, and `generateMipmaps = false`. UV `(0, 0)` maps to top-left `(-W/2, -W/2)` and `(1, 1)` maps to bottom-right `(+W/2, +W/2)` in world XZ.

| File | Resolution | Color Space | Channel Packing |
| :--- | :--- | :--- | :--- |
| `albedo.jpg` | Source native (e.g. `2000×2000`, q93) | `THREE.SRGBColorSpace` | RGB photographic plate (decoded sRGB→linear automatically on WebGL2) |
| `water_mask.png` | `1024×1024` RGBA | `THREE.NoColorSpace` | **R**: active fluid/motion mask · **G**: wet shore / transition zone · **B**: high-energy highlight/foam mask · **A**: localized emissive/sunset reflection mask |
| `depth.png` | `1024×1024` RGBA | `THREE.NoColorSpace` | **R**: 3D elevation heightfield `[0..1]` · **G**: baked cavity/contact AO · **B**: fluid depth proxy (distance inside active mask) · **A**: secondary sway mask (foliage/canopy/flags) |
| `normal.png` | `1024×1024` RGB | `THREE.NoColorSpace` | World-space normal map `(n * 0.5 + 0.5)` from macro heightfield gradient + fine luminance micro-relief |
| `flow_map.png` | `1024×1024` RGBA | `THREE.NoColorSpace` | **R**: `vx * 0.5 + 0.5` · **G**: `vz * 0.5 + 0.5` · **B**: normalized speed · **A**: normalized turbulence |

### Python Baking Blueprint (`PIL`, `numpy`, `scipy.ndimage`)

1. **Trace the fluid corridor & obstacles in normalized `[0, 1]` UV coordinates**:
   - Build polygon masks via `PIL.ImageDraw.polygon`.
   - Refine edges with image RGB cues (e.g., exclude overhanging dark green foliage using `g - max(r * 0.92, b * 1.08)`).
   - Zero out fluid masks cleanly over static obstacles (boulders, piers, vehicles, figures) with Gaussian feathering (`sigma = 2.0–2.5`).
   - Protect deep fluid interiors using `binary_erosion` + `gaussian_filter` so dark wave shadows don't punch holes.
2. **Generate analytical hydraulic flow with obstacle dipole deflection**:
   - Compute nearest-segment tangent `(tx, tz)` along a polyline centerline and smooth heavily (`sigma = 16`).
   - Accelerate speed through foam/rapids/center zones; decelerate along shallow edges.
   - For each obstacle `(bu, bv, ru, rv)`, apply:
     - **Dipole deflection**: `vx -= (2 * u_dot_t * ux - tx) * gain * r_ratio * falloff`
     - **Lateral parting push** perpendicular to tangent
     - **Downstream wake swirl & turbulence boost** (`along > -rad * 0.2`)
   - Multiply final `(vx, vz, speed, turb)` by `smoothstep(0.05, 0.45, water_mask)` and clip magnitude to `<= 1.0`.
3. **Bake heightfield (`depth.png` R) & AO (`depth.png` G)**:
   - Use smooth polygon borders (`gaussian_filter(..., sigma=9..10)`) for hills and sandbars so Clay/Normals passes show zero harsh straight polygon seams.
   - Add multi-scale photographic luminance relief (`luma_lo`, `luma_mid - luma_lo`, `luma_hi - luma_mid`) on vegetation, rocks, and ground so **White Model** reads as detailed 3D relief.
   - Extrude upright foreground subjects (people, pets, poles) narrowly from dark silhouette masks **excluding flat ground/water reflections**.
   - Always output a 2×2 `bake_debug.jpg` montage (`[Original+Edges+Subjects | Masks RGB | Depth*AO | Flow RG]`) and visually inspect before wiring Three.js.

---

## 2. Pixel-Locked Subject Editing (`image-generator` → Composite)

When the user asks to add, swap, or edit an object inside an already-baked photo scene (e.g., *"add dog near man"*):

1. Pass the **original full-res plate** to `image-generator` requesting identical framing, lighting, rim color, ground reflection, and grain.
2. Resize the edited image to exact `orig_full.size` with `Image.Resampling.LANCZOS`.
3. Blend **only a feathered elliptical patch** enclosing the new subject, contact reflection, and shadows onto the pristine original plate so 95–98% of the photo stays pixel-locked with zero drift:
   ```python
   ell_d = np.sqrt(((fu - cu) / ru) ** 2 + ((fv - cv) / rv) ** 2)
   blend = 1.0 - smoothstep(0.55, 1.0, ell_d)
   ring = (ell_d >= 0.90) & (ell_d <= 1.25)
   shift = orig_full[ring].mean(axis=0) - edit_full[ring].mean(axis=0)
   comp = orig_full * (1.0 - blend[..., None]) + np.clip(edit_full + shift, 0, 1) * blend[..., None]
   ```
4. Extract the new upright silhouette mask strictly inside the body bounding box (excluding flat mud/water reflection below paws/feet) using `diff_mag = np.linalg.norm(rgb - orig_small, axis=-1)`.
5. Exclude the new mask from `water_mask`, extrude it proportionally in `depth.png` (e.g., dog `0.24` next to standing person `0.42`), add soft contact AO around its base, save a zoomed `composite_crop.jpg`, and visually verify zero seam before rebuilding.

---

## 3. Battle-Tested GLSL ES 1.00 Pitfalls & Fixes

Three.js `ShaderMaterial` defaults to GLSL ES 1.00 unless `glslVersion: THREE.GLSL3` is set. Follow these guards to prevent silent Metal/ANGLE failures and NaN bloom squares:

- **No `transpose()` or `mat3(mat4)` constructors**:
  ```glsl
  mat3 mat3Transpose(mat3 m) {
    return mat3(
      m[0][0], m[1][0], m[2][0],
      m[0][1], m[1][1], m[2][1],
      m[0][2], m[1][2], m[2][2]
    );
  }
  mat3 W = mat3(viewMatrix[0].xyz, viewMatrix[1].xyz, viewMatrix[2].xyz);
  ```
- **Never call `pow(negative, k)` or `pow(0.0, k)`**: Replace `pow(x, 2.0)` with `x * x`. Guard fractional powers with `pow(max(x, 0.0001), k)`.
- **Dual-phase flow advection with non-water bleed protection**:
  ```glsl
  float phase0 = fract(uTime * uFlowSpeed);
  float phase1 = fract(uTime * uFlowSpeed + 0.5);
  float flowLerp = abs(2.0 * phase0 - 1.0);
  float advScale = 0.019 * (0.45 + 0.85 * speedNorm); // float, NOT vec2!
  vec2 uv0 = clamp(vWorldUV - rawFlow * phase0 * advScale, 0.001, 0.999);
  vec2 uv1 = clamp(vWorldUV - rawFlow * phase1 * advScale, 0.001, 0.999);
  float w0Valid = smoothstep(0.28, 0.72, texture2D(uWaterMaskMap, uv0).r);
  float w1Valid = smoothstep(0.28, 0.72, texture2D(uWaterMaskMap, uv1).r);
  vec3 adv0 = mix(basePhoto, texture2D(uAlbedoMap, clamp(uv0 + refr, 0.001, 0.999)).rgb, w0Valid);
  vec3 adv1 = mix(basePhoto, texture2D(uAlbedoMap, clamp(uv1 + refr, 0.001, 0.999)).rgb, w1Valid);
  vec3 photoAdvected = mix(adv0, adv1, flowLerp);
  ```
- **Eliminate wave-trough terrain poke-through holes**:
  - In `terrain.vert.glsl`: depress the riverbed beneath open fluid (`displaced.y += h * uHeightScale - smoothstep(0.32, 0.72, waterM) * 0.16;`).
  - In `water.vert.glsl`: lift open fluid slightly and clamp negative troughs (`displaced.y += baseHeight + max(hC, -0.065) + mix(-0.09, 0.08, smoothstep(0.22, 0.58, waterMask));`).
- **Avoid double-gamma washout on photo-backed scenes**:
  - Load `albedo.jpg` as `THREE.SRGBColorSpace` (linearized automatically in GLSL) and use gentle highlight roll-off (`acesSoftHighlights`) instead of heavy ACES S-curves + bright ambient fills that lift deep dark twilight shadows into milky gray-green.
  - Apply `linearToSRGB` + 35mm animated film grain **only** on Beauty (or when `postOnDiagnostic` is toggled on); keep `Normals`, `White Model`, and `Motion Vectors` mathematically exact.
- **3DGS Covariance Projection & Surface Crossfade**:
  - Project $\Sigma_{3D} = M M^T \to \Sigma_{2D} = J W \Sigma_{3D} W^T J^T$ using explicit `mat3Transpose`, clamping extreme screen radii (`[1.0, 44.0]` px) to avoid giant blurry blobs.
  - For built-in photo scenes in Beauty mode: keep `surfaceAlpha = 1.0, splatOpacityBoost = 0.0` at `uSplatScale >= 0.90` for razor-sharp photography, smoothly dissolving (`smoothstep(0.90, 0.42, uSplatScale)`) into all ~58k photo-colored 3DGS splats as `Splat scale` drops.
  - For uploaded custom `.ply`/`.splat` files: set `uIsCustomSplats = 1.0`, hide the photo mesh, and render splats across all 5 diagnostic passes.
- **Clean console favicon**: Include an inline data-URI `<link rel="icon" ...>` in `index.html` so headless Chromium reports `0` console 404 errors.
