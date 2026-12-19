#!/usr/bin/env node
/**
 * Deterministic headless Chrome (Metal/ANGLE WebGL2) + CDP + ffmpeg capture CLI
 * for Photo-to-3DGS + Real-Time GLSL Fluid multi-pass lookdev showcases.
 *
 * Requires: Node 22+ (native fetch + WebSocket), Google Chrome, ffmpeg.
 *
 * Usage:
 *   node record_demo.mjs --project <dir> --inspect [--square | --4x5]
 *   node record_demo.mjs --project <dir> --record  [--square | --4x5] [--out file.mp4]
 *
 * Flags:
 *   --project <dir>        Vite project root containing built dist/ (default: cwd)
 *   --inspect              Capture 6 diagnostic PNGs + print console/WebGL errors
 *   --record               Record choreographed MP4 + 3x2 contact sheet
 *   --beauty-only          Record pure RGB Beauty pass (no diagnostic layer switches)
 *   --hide-hud             Hide the HUD overlay during capture
 *   --square               1080x1080 (1:1) framing
 *   --4x5                  1080x1350 (4:5) framing
 *   --out <path>           Output MP4 path (default: <project>/demo-x[-1x1|-4x5].mp4)
 *   --scratch <dir>        Directory for inspection PNGs & contact sheets
 *   --duration <sec>       Video length in seconds (default: 16)
 *   --fps <n>              Frames per second (default: 30)
 *   --port <n>             Vite preview port (default: 4173)
 *   --cdp-port <n>         Chrome remote debugging port (default: 9222)
 *   --demo-global <name>   Window demo hook name (default: auto-detect __PHOTO_3DGS_DEMO__ or __PRIMEVAL_DEMO__)
 *   --distance-start <n>   Start spherical camera distance override
 *   --distance-end <n>     Mid-shot spherical camera distance override
 *   --polar-base <n>       Base polar angle offset override
 */

import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

function parseArgs(argv) {
  const opts = {
    project: process.cwd(),
    mode: argv.includes('--record') ? 'record' : 'inspect',
    aspect: argv.includes('--square') ? '1x1' : argv.includes('--4x5') ? '4x5' : '16x9',
    out: null,
    scratch: null,
    duration: 16.0,
    fps: 30,
    port: 4173,
    cdpPort: 9222,
    demoGlobal: null,
    distanceStart: null,
    distanceEnd: null,
    polarBase: null,
    beautyOnly: argv.includes('--beauty-only'),
    hideHud: argv.includes('--hide-hud'),
  };

  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    const next = argv[i + 1];
    if (a === '--project' && next) { opts.project = path.resolve(next); i++; }
    else if (a === '--out' && next) { opts.out = path.resolve(next); i++; }
    else if (a === '--scratch' && next) { opts.scratch = path.resolve(next); i++; }
    else if (a === '--duration' && next) { opts.duration = Number(next); i++; }
    else if (a === '--fps' && next) { opts.fps = Number(next); i++; }
    else if (a === '--port' && next) { opts.port = Number(next); i++; }
    else if (a === '--cdp-port' && next) { opts.cdpPort = Number(next); i++; }
    else if (a === '--demo-global' && next) { opts.demoGlobal = next; i++; }
    else if (a === '--distance-start' && next) { opts.distanceStart = Number(next); i++; }
    else if (a === '--distance-end' && next) { opts.distanceEnd = Number(next); i++; }
    else if (a === '--polar-base' && next) { opts.polarBase = Number(next); i++; }
  }

  return opts;
}

function findChromeBinary() {
  if (process.env.CHROME_BIN && fs.existsSync(process.env.CHROME_BIN)) {
    return process.env.CHROME_BIN;
  }
  const candidates = [
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/Applications/Chromium.app/Contents/MacOS/Chromium',
    '/usr/bin/google-chrome',
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser',
  ];
  for (const c of candidates) {
    if (fs.existsSync(c)) return c;
  }
  throw new Error('Could not find Chrome/Chromium binary. Set CHROME_BIN=/path/to/chrome.');
}

const OPTS = parseArgs(process.argv.slice(2));
const WIDTH = OPTS.aspect === '16x9' ? 1920 : 1080;
const HEIGHT = OPTS.aspect === '4x5' ? 1350 : 1080;
const TOTAL_FRAMES = Math.round(OPTS.fps * OPTS.duration);

const suffix = OPTS.aspect === '16x9' ? '' : `-${OPTS.aspect}`;
const SCRATCH_DIR = OPTS.scratch || path.join(os.tmpdir(), 'photo-3dgs-demo-capture');
const INSPECT_DIR = path.join(SCRATCH_DIR, `inspect${suffix}`);
const OUTPUT_VIDEO = OPTS.out || path.join(OPTS.project, `demo-x${suffix}.mp4`);
const CONTACT_SHEET = path.join(SCRATCH_DIR, `contact-sheet${suffix}${OPTS.beautyOnly ? '-clean' : ''}.jpg`);
const CHROME_PROFILE = path.join(os.tmpdir(), `photo-3dgs-chrome-${OPTS.cdpPort}`);
const CHROME_BIN = findChromeBinary();

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const lerp = (a, b, t) => a + (b - a) * t;
const clamp01 = (t) => Math.max(0, Math.min(1, t));
const easeInOutCubic = (t) => {
  const x = clamp01(t);
  return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
};
const easeOutCubic = (t) => 1 - Math.pow(1 - clamp01(t), 3);

function defaultCameraProfile(aspect) {
  if (aspect === '1x1') return { dStart: 40.5, dEnd: 37.2, polarBase: -0.05, azAmp: 0.07, polAmp: 0.03 };
  if (aspect === '4x5') return { dStart: 36.5, dEnd: 33.8, polarBase: -0.04, azAmp: 0.065, polAmp: 0.028 };
  return { dStart: 23.2, dEnd: 20.6, polarBase: 0.0, azAmp: 0.085, polAmp: 0.032 };
}

function choreograph(tSec) {
  const norm = clamp01(tSec / OPTS.duration);
  const prof = defaultCameraProfile(OPTS.aspect);
  const dStart = OPTS.distanceStart ?? prof.dStart;
  const dEnd = OPTS.distanceEnd ?? prof.dEnd;
  const polarBase = OPTS.polarBase ?? prof.polarBase;

  const base = {
    azimuthDelta: Math.sin(norm * Math.PI * 2 - 0.5) * prof.azAmp,
    polarDelta: polarBase + Math.cos(norm * Math.PI * 2) * prof.polAmp,
    distance: lerp(dStart, dEnd, Math.sin(norm * Math.PI)),
    splatScale: 1.0,
    pointDensity: 1.0,
    splitEnabled: false,
    renderMode: 0,
    leftMode: 0,
    rightMode: 1,
    splitPos: 0.5,
  };

  if (OPTS.beautyOnly) {
    return {
      ...base,
      distance: lerp(dStart, dEnd, 0.5 - 0.5 * Math.cos(norm * Math.PI * 2)),
      renderMode: 0,
      splitEnabled: false,
      splatScale: 1.0,
    };
  }

  // Beat 1: 0% - 17.5% — Beauty hero hold
  if (norm < 0.175) return { ...base, renderMode: 0 };

  // Beat 2: 17.5% - 38.75% — Split View (Beauty | Split Normals) wipe
  if (norm < 0.3875) {
    const local = (norm - 0.175) / 0.2125;
    const splitPos = local < 0.52
      ? lerp(0.88, 0.22, easeInOutCubic(local / 0.52))
      : lerp(0.22, 0.50, easeInOutCubic((local - 0.52) / 0.48));
    return { ...base, splitEnabled: true, leftMode: 0, rightMode: 1, splitPos };
  }

  // Beat 3: 38.75% - 57.5% — Split View (Beauty | Motion Vectors) wipe
  if (norm < 0.575) {
    const local = (norm - 0.3875) / 0.1875;
    const splitPos = local < 0.55
      ? lerp(0.86, 0.20, easeInOutCubic(local / 0.55))
      : lerp(0.20, 0.48, easeInOutCubic((local - 0.55) / 0.45));
    return { ...base, splitEnabled: true, leftMode: 0, rightMode: 4, splitPos };
  }

  // Beat 4: 57.5% - 71.25% — Fullscreen White Model (Clay + AO)
  if (norm < 0.7125) return { ...base, renderMode: 3 };

  // Beat 5a: 71.25% - 78.75% — Fullscreen Point Cloud
  if (norm < 0.7875) return { ...base, renderMode: 2 };

  // Beat 5b: 78.75% - 86.25% — Morph splatScale 0.18 -> 1.0 back into Beauty
  if (norm < 0.8625) {
    const local = easeOutCubic((norm - 0.7875) / 0.075);
    return { ...base, renderMode: 0, splatScale: lerp(0.18, 1.0, local) };
  }

  // Beat 6: 86.25% - 100% — Closing Beauty hero hold
  return { ...base, renderMode: 0 };
}

async function waitForHttp(url, timeoutMs = 15000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(url);
      if (res.ok) return res;
    } catch {
      // retry
    }
    await sleep(150);
  }
  throw new Error(`Timed out waiting for ${url}`);
}

class CDPClient {
  constructor(wsUrl) {
    this.ws = new WebSocket(wsUrl);
    this.nextId = 1;
    this.pending = new Map();
    this.listeners = new Map();

    this.ready = new Promise((resolve, reject) => {
      this.ws.addEventListener('open', () => resolve());
      this.ws.addEventListener('error', (err) => reject(err));
    });

    this.ws.addEventListener('message', (evt) => {
      const msg = JSON.parse(String(evt.data));
      if (msg.id && this.pending.has(msg.id)) {
        const { resolve, reject } = this.pending.get(msg.id);
        this.pending.delete(msg.id);
        if (msg.error) reject(new Error(msg.error.message || JSON.stringify(msg.error)));
        else resolve(msg.result);
      } else if (msg.method && this.listeners.has(msg.method)) {
        for (const fn of this.listeners.get(msg.method)) fn(msg.params);
      }
    });
  }

  on(method, fn) {
    if (!this.listeners.has(method)) this.listeners.set(method, []);
    this.listeners.get(method).push(fn);
  }

  send(method, params = {}) {
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }

  async eval(expression) {
    const res = await this.send('Runtime.evaluate', {
      expression,
      awaitPromise: true,
      returnByValue: true,
    });
    if (res.exceptionDetails) {
      throw new Error(res.exceptionDetails.text || JSON.stringify(res.exceptionDetails));
    }
    return res.result?.value;
  }

  close() {
    try { this.ws.close(); } catch { /* ignore */ }
  }
}

async function run() {
  fs.mkdirSync(SCRATCH_DIR, { recursive: true });
  fs.mkdirSync(INSPECT_DIR, { recursive: true });
  fs.rmSync(CHROME_PROFILE, { recursive: true, force: true });

  console.log(`[1/4] Starting Vite preview in ${OPTS.project} on http://127.0.0.1:${OPTS.port}...`);
  const server = spawn(
    'npx',
    ['vite', 'preview', '--port', String(OPTS.port), '--strictPort', '--host', '127.0.0.1'],
    { cwd: OPTS.project, stdio: ['ignore', 'pipe', 'pipe'] },
  );

  let chrome = null;
  let cdp = null;
  const errors = [];
  const warnings = [];

  try {
    await waitForHttp(`http://127.0.0.1:${OPTS.port}/`);

    const angleBackend = process.env.CHROME_ANGLE || (process.platform === 'darwin' ? 'metal' : 'default');
    console.log(`[2/4] Launching Chrome (${WIDTH}x${HEIGHT}, angle=${angleBackend})...`);
    chrome = spawn(
      CHROME_BIN,
      [
        '--headless=new',
        `--remote-debugging-port=${OPTS.cdpPort}`,
        `--user-data-dir=${CHROME_PROFILE}`,
        '--use-gl=angle',
        `--use-angle=${angleBackend}`,
        '--enable-webgl',
        '--ignore-gpu-blocklist',
        '--no-first-run',
        '--no-default-browser-check',
        '--hide-scrollbars',
        '--mute-audio',
        `--window-size=${WIDTH},${HEIGHT}`,
        'about:blank',
      ],
      { stdio: ['ignore', 'ignore', 'pipe'] },
    );

    const listRes = await waitForHttp(`http://127.0.0.1:${OPTS.cdpPort}/json/list`);
    const targets = await listRes.json();
    const pageTarget = targets.find((t) => t.type === 'page') || targets[0];
    if (!pageTarget?.webSocketDebuggerUrl) {
      throw new Error('Could not find Chrome page target for CDP.');
    }

    cdp = new CDPClient(pageTarget.webSocketDebuggerUrl);
    await cdp.ready;

    await cdp.send('Page.enable');
    await cdp.send('Runtime.enable');
    await cdp.send('Log.enable');
    await cdp.send('Emulation.setDeviceMetricsOverride', {
      width: WIDTH,
      height: HEIGHT,
      deviceScaleFactor: 1,
      mobile: false,
    });

    cdp.on('Runtime.consoleAPICalled', (p) => {
      const text = (p.args || []).map((a) => a.value ?? a.description ?? '').join(' ');
      if (p.type === 'error') errors.push(`[console.error] ${text}`);
      else if (p.type === 'warning') warnings.push(`[console.warn] ${text}`);
    });
    cdp.on('Runtime.exceptionThrown', (p) => {
      errors.push(`[exception] ${p.exceptionDetails?.text || ''} ${p.exceptionDetails?.exception?.description || ''}`);
    });
    cdp.on('Log.entryAdded', (p) => {
      const e = p.entry;
      if (e.level === 'error') errors.push(`[log.error] ${e.text}`);
      else if (e.level === 'warning' && /webgl|shader|gl_|framebuffer/i.test(e.text)) {
        warnings.push(`[log.warn] ${e.text}`);
      }
    });

    console.log('[3/4] Loading app in ?demo=1 mode...');
    await cdp.send('Page.navigate', { url: `http://127.0.0.1:${OPTS.port}/?demo=1` });

    const candidates = OPTS.demoGlobal
      ? [OPTS.demoGlobal]
      : ['__PHOTO_3DGS_DEMO__', '__PRIMEVAL_DEMO__'];
    const detectExpr = candidates.map((n) => `(window[${JSON.stringify(n)}] ? ${JSON.stringify(n)} : null)`).join(' || ');

    let hookName = null;
    const waitStart = Date.now();
    while (Date.now() - waitStart < 20000) {
      try {
        hookName = await cdp.eval(detectExpr);
        if (hookName) break;
      } catch {
        // page still loading
      }
      await sleep(150);
    }
    if (!hookName) {
      throw new Error(`Demo hook (${candidates.join(' / ')}) did not initialize within 20s.`);
    }

    const glInfo = await cdp.eval(`(() => {
      const c = document.querySelector('canvas');
      const gl = c && (c.getContext('webgl2') || c.getContext('webgl'));
      if (!gl) return 'NO_WEBGL';
      const dbg = gl.getExtension('WEBGL_debug_renderer_info');
      return dbg ? gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER);
    })()`);
    console.log(`WebGL renderer: ${glInfo} | hook: window.${hookName}`);
    await sleep(250);

    if (OPTS.hideHud) {
      await cdp.eval("(() => { const h = document.getElementById('hud') || document.querySelector('.hud, .hud-root'); if (h) h.style.display = 'none'; })()");
    }

    const callHook = (state, t) =>
      `window[${JSON.stringify(hookName)}].setState(${JSON.stringify(state)}); window[${JSON.stringify(hookName)}].renderAt(${t.toFixed(4)});`;

    if (OPTS.mode === 'inspect') {
      console.log(`[4/4] Capturing 6 inspection PNGs (${WIDTH}x${HEIGHT}) -> ${INSPECT_DIR}`);
      const prof = defaultCameraProfile(OPTS.aspect);
      const camOverride = {
        distance: OPTS.distanceStart ?? (OPTS.aspect === '16x9' ? undefined : prof.dStart - 1.0),
        polarDelta: OPTS.polarBase ?? prof.polarBase,
      };
      if (camOverride.distance === undefined) delete camOverride.distance;

      const shots = [
        { name: 'beauty.png', state: { ...camOverride, renderMode: 0, splitEnabled: false, splatScale: 1.0 }, t: 1.8 },
        { name: 'normals.png', state: { ...camOverride, renderMode: 1, splitEnabled: false, splatScale: 1.0 }, t: 2.2 },
        { name: 'pointcloud.png', state: { ...camOverride, renderMode: 2, splitEnabled: false, splatScale: 1.0 }, t: 2.5 },
        { name: 'whitemodel.png', state: { ...camOverride, renderMode: 3, splitEnabled: false, splatScale: 1.0 }, t: 2.8 },
        { name: 'motionvectors.png', state: { ...camOverride, renderMode: 4, splitEnabled: false, splatScale: 1.0 }, t: 3.1 },
        {
          name: 'split.png',
          state: { ...camOverride, splitEnabled: true, leftMode: 0, rightMode: 4, splitPos: 0.5, splatScale: 1.0 },
          t: 3.4,
        },
      ];

      for (const shot of shots) {
        const t0 = Date.now();
        await cdp.eval(callHook(shot.state, shot.t));
        const { data } = await cdp.send('Page.captureScreenshot', { format: 'png' });
        const outPath = path.join(INSPECT_DIR, shot.name);
        fs.writeFileSync(outPath, Buffer.from(data, 'base64'));
        console.log(`  saved ${shot.name} (${Date.now() - t0} ms, ${(Buffer.byteLength(data, 'base64') / 1024).toFixed(0)} KB)`);
      }

      console.log(`Console errors: ${errors.length}`);
      errors.forEach((e) => console.error(' ', e));
      console.log(`Relevant warnings: ${warnings.length}`);
      warnings.forEach((w) => console.warn(' ', w));
      if (errors.length > 0) process.exitCode = 1;
    } else {
      console.log(`[4/4] Recording ${TOTAL_FRAMES} frames (${OPTS.duration}s @ ${OPTS.fps}fps, ${WIDTH}x${HEIGHT}) -> ${OUTPUT_VIDEO}`);
      fs.mkdirSync(path.dirname(OUTPUT_VIDEO), { recursive: true });
      const ffmpeg = spawn(
        'ffmpeg',
        [
          '-y',
          '-f', 'image2pipe',
          '-vcodec', 'png',
          '-framerate', String(OPTS.fps),
          '-i', '-',
          '-c:v', 'libx264',
          '-profile:v', 'high',
          '-level', '4.2',
          '-pix_fmt', 'yuv420p',
          '-crf', '17',
          '-preset', 'medium',
          '-movflags', '+faststart',
          OUTPUT_VIDEO,
        ],
        { stdio: ['pipe', 'ignore', 'pipe'] },
      );

      let ffmpegErr = '';
      ffmpeg.stderr.on('data', (chunk) => { ffmpegErr += chunk.toString(); });

      const startAll = Date.now();
      for (let frame = 0; frame < TOTAL_FRAMES; frame++) {
        const tSec = frame / OPTS.fps;
        await cdp.eval(callHook(choreograph(tSec), tSec));
        const { data } = await cdp.send('Page.captureScreenshot', { format: 'png' });
        const buf = Buffer.from(data, 'base64');
        if (!ffmpeg.stdin.write(buf)) {
          await new Promise((r) => ffmpeg.stdin.once('drain', r));
        }

        if (frame % 30 === 0 || frame === TOTAL_FRAMES - 1) {
          const elapsedS = ((Date.now() - startAll) / 1000).toFixed(1);
          const pct = (((frame + 1) / TOTAL_FRAMES) * 100).toFixed(0);
          const avgMs = ((Date.now() - startAll) / (frame + 1)).toFixed(0);
          console.log(`  frame ${frame + 1}/${TOTAL_FRAMES} (${pct}%) — ${avgMs} ms/frame — ${elapsedS}s elapsed`);
        }
      }

      ffmpeg.stdin.end();
      const ffCode = await new Promise((resolve) => ffmpeg.on('close', resolve));
      if (ffCode !== 0) {
        throw new Error(`ffmpeg exited with code ${ffCode}: ${ffmpegErr.slice(-800)}`);
      }

      const fIdx = [0.073, 0.302, 0.490, 0.646, 0.760, 0.927].map((r) => Math.min(TOTAL_FRAMES - 1, Math.round(r * TOTAL_FRAMES)));
      const selectExpr = fIdx.map((n) => `eq(n,${n})`).join('+');
      const tileScale = OPTS.aspect === '1x1' ? '540:540' : OPTS.aspect === '4x5' ? '480:600' : '640:360';
      const cs = spawn(
        'ffmpeg',
        ['-y', '-i', OUTPUT_VIDEO, '-vf', `select='${selectExpr}',scale=${tileScale},tile=3x2`, '-frames:v', '1', '-q:v', '2', CONTACT_SHEET],
        { stdio: 'ignore' },
      );
      await new Promise((resolve, reject) => {
        cs.on('close', (code) => (code === 0 ? resolve() : reject(new Error(`contact sheet failed: ${code}`))));
      });

      const stat = fs.statSync(OUTPUT_VIDEO);
      console.log(`Done! ${OUTPUT_VIDEO} (${(stat.size / (1024 * 1024)).toFixed(2)} MB)`);
      console.log(`Contact sheet: ${CONTACT_SHEET}`);
      console.log(`Console errors: ${errors.length}`);
      errors.forEach((e) => console.error(' ', e));
      if (errors.length > 0) process.exitCode = 1;
    }
  } finally {
    if (cdp) cdp.close();
    if (chrome) chrome.kill('SIGKILL');
    server.kill('SIGTERM');
    await sleep(200);
    fs.rmSync(CHROME_PROFILE, { recursive: true, force: true });
  }
}

run().catch((err) => {
  console.error('Fatal:', err);
  process.exit(1);
});
