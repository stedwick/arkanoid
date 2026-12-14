import * as THREE from "three";
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js";
import { OutputPass } from "three/examples/jsm/postprocessing/OutputPass.js";
import { RenderPass } from "three/examples/jsm/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/examples/jsm/postprocessing/UnrealBloomPass.js";
import { gameplayStart, gameplayStop, happytime, isMuted, onMuteChange, toggleMute } from "./platform";
import type { ModeController } from "./retro";

const PALETTE = {
  background: "#161826",
  foreground: "#d7def7",
  accent: "#7aa2f7",
  muted: "#414868",
  red: "#f7768e",
  orange: "#ff9e64",
  yellow: "#e0af68",
  green: "#9ece6a",
  cyan: "#44d1db",
  magenta: "#bb9af7",
} as const;

const ROW_KEYS = ["red", "orange", "yellow", "green", "cyan", "magenta"] as const;
const CHIME_SCALE = [392.0, 440.0, 493.88, 587.33, 659.25, 783.99, 880.0, 987.77, 1174.66, 1318.51];

const PLAY_W = 19.2;
const PLAY_D = 16.8;
const HALF_W = PLAY_W / 2;
const TOP_Z = -PLAY_D / 2;
const BOTTOM_Z = PLAY_D / 2;

const ROWS = 6;
const COLS = 10;
const TOTAL_BRICKS = ROWS * COLS;
const BRICK_W = 1.62;
const BRICK_H = 0.56;
const BRICK_D = 0.70;
const BRICK_GAP_X = 0.22;
const BRICK_GAP_Z = 0.20;
const BRICK_START_Z = TOP_Z + 1.50;

const PADDLE_W = 4.3;
const PADDLE_HW = PADDLE_W / 2;
const PADDLE_H = 0.44;
const PADDLE_D = 0.58;
const PADDLE_HD = PADDLE_D / 2;
const PADDLE_Z = BOTTOM_Z - 1.45;
const PADDLE_SPEED = 20;

const BALL_R = 0.35;
const BALL_Y = 0.42;
const BASE_SPEED = 11.0;
const MAX_SPEED = 13.2;
const MAX_LIVES = 3;

const TRAIL_COUNT = 14;
const SHARD_POOL = 96;
const RING_POOL = 18;
const SPARK_COUNT = 220;
const AMBIENT_COUNT = 64;
const STEP = 1 / 120;
const BEST_KEY = "philokanoid:modern:best";

type ModernState = "title" | "playing" | "paused" | "over" | "won" | "help";

interface BrickItem {
  mesh: THREE.Mesh;
  mat: THREE.MeshStandardMaterial;
  row: number;
  col: number;
  x: number;
  z: number;
  baseY: number;
  color: THREE.Color;
  alive: boolean;
  spawnDelay: number;
  jolt: number;
}

interface ShardItem {
  mesh: THREE.Mesh;
  mat: THREE.MeshStandardMaterial;
  active: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  rx: number;
  ry: number;
  rz: number;
  life: number;
  maxLife: number;
}

interface RingItem {
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
  active: boolean;
  life: number;
  maxLife: number;
  maxScale: number;
}

interface SparkItem {
  active: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  maxLife: number;
  r: number;
  g: number;
  b: number;
}

const _tmpColor = new THREE.Color();
const _white = new THREE.Color("#ffffff");
const _black = new THREE.Color("#000000");

function loadBest(): number | null {
  try {
    const raw = localStorage.getItem(BEST_KEY);
    if (!raw) return null;
    const val = Number(JSON.parse(raw));
    return Number.isFinite(val) ? val : null;
  } catch {
    return null;
  }
}

function saveBest(val: number) {
  try {
    localStorage.setItem(BEST_KEY, JSON.stringify(val));
  } catch {}
}

function mixPalette(hexA: string, hexB: string, t: number): THREE.Color {
  return new THREE.Color(hexA).lerp(new THREE.Color(hexB), t);
}

function makeBoardTexture(): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = 512;
  c.height = 512;
  const ctx = c.getContext("2d")!;
  const base = mixPalette(PALETTE.background, "#ffffff", 0.045);
  ctx.fillStyle = `#${base.getHexString()}`;
  ctx.fillRect(0, 0, 512, 512);

  const grad = ctx.createRadialGradient(256, 230, 20, 256, 256, 320);
  const glow = mixPalette(PALETTE.accent, PALETTE.background, 0.84);
  grad.addColorStop(0, `#${glow.getHexString()}`);
  grad.addColorStop(1, `#${base.getHexString()}`);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 512, 512);

  const line = mixPalette(PALETTE.muted, PALETTE.background, 0.66);
  ctx.strokeStyle = `#${line.getHexString()}`;
  ctx.lineWidth = 1.5;
  for (let i = 0; i <= 512; i += 32) {
    ctx.beginPath(); ctx.moveTo(i, 0); ctx.lineTo(i, 512); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(0, i); ctx.lineTo(512, i); ctx.stroke();
  }

  ctx.strokeStyle = `#${mixPalette(PALETTE.accent, PALETTE.background, 0.76).getHexString()}`;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(256, 270, 96, 0, Math.PI * 2);
  ctx.stroke();

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function makeBrickTexture(hexColor: string, rowIndex: number): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = 256;
  c.height = 128;
  const ctx = c.getContext("2d")!;
  const main = new THREE.Color(hexColor);
  const hi = main.clone().lerp(_white, 0.32);
  const lo = main.clone().lerp(_black, 0.28);

  const grad = ctx.createLinearGradient(0, 0, 0, 128);
  grad.addColorStop(0, `#${hi.getHexString()}`);
  grad.addColorStop(0.5, `#${main.getHexString()}`);
  grad.addColorStop(1, `#${lo.getHexString()}`);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 256, 128);

  ctx.strokeStyle = `#${main.clone().lerp(_white, 0.55).getHexString()}`;
  ctx.lineWidth = 6;
  ctx.strokeRect(14, 14, 228, 100);

  ctx.fillStyle = "rgba(255,255,255,0.16)";
  ctx.fillRect(22, 22, 212, 24);
  if (rowIndex % 2 === 1) {
    ctx.fillStyle = "rgba(255,255,255,0.12)";
    for (let x = 28; x < 230; x += 28) ctx.fillRect(x, 76, 14, 12);
  } else {
    ctx.fillStyle = "rgba(255,255,255,0.10)";
    ctx.fillRect(40, 82, 176, 8);
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function makeRoundedRectShape(w: number, h: number, r: number): THREE.Shape {
  const s = new THREE.Shape();
  const x = -w / 2;
  const y = -h / 2;
  s.moveTo(x + r, y);
  s.lineTo(x + w - r, y);
  s.quadraticCurveTo(x + w, y, x + w, y + r);
  s.lineTo(x + w, y + h - r);
  s.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  s.lineTo(x + r, y + h);
  s.quadraticCurveTo(x, y + h, x, y + h - r);
  s.lineTo(x, y + r);
  s.quadraticCurveTo(x, y, x + r, y);
  return s;
}

function makeBeveledBrickGeometry(w: number, d: number, h: number): THREE.ExtrudeGeometry {
  const bevel = 0.08;
  const shape = makeRoundedRectShape(w - bevel * 2, d - bevel * 2, 0.12);
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: h - bevel * 2,
    bevelEnabled: true,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelSegments: 3,
    curveSegments: 8,
  });
  geo.rotateX(-Math.PI / 2);
  geo.center();
  const pos = geo.attributes.position;
  const uv = geo.attributes.uv;
  for (let i = 0; i < pos.count; i++) {
    const u = THREE.MathUtils.clamp((pos.getX(i) + w / 2) / w, 0, 1);
    const v = THREE.MathUtils.clamp(1 - (pos.getZ(i) + d / 2) / d, 0, 1);
    uv.setXY(i, u, v);
  }
  uv.needsUpdate = true;
  return geo;
}

export function mountModern(root: HTMLElement, onBack: () => void): ModeController {
  root.innerHTML = `
    <div class="modern-shell">
      <div class="modern-canvas-host" id="modern-host"></div>

      <header class="mode-bar modern-bar">
        <div class="mode-bar-left">
          <button class="bar-btn" id="modern-back" type="button">← Modes</button>
          <span class="mode-tag modern-tag">MODERN 3D</span>
        </div>
        <div class="modern-stats">
          <span>SCORE <strong id="modern-score">0</strong></span>
          <span class="stat-sep">·</span>
          <span>BEST <strong id="modern-best">—</strong></span>
        </div>
        <div class="mode-bar-right">
          <button class="bar-btn" id="modern-help-btn" type="button" aria-label="Controls">?</button>
          <button class="bar-btn" id="modern-pause-btn" type="button">Pause</button>
          <button class="bar-btn" id="modern-mute" type="button">SFX ON</button>
        </div>
      </header>

      <div id="modern-title" class="modern-screen show">
        <div class="modern-card">
          <p class="modern-eyebrow">PHILOKANOID · MODERN EDITION</p>
          <h1>MODERN 3D</h1>
          <p>Smash all 60 neon bricks with your sculpted Vaus paddle.</p>
          <p class="modern-hint"><span class="mkey">← →</span>, <span class="mkey">A D</span>, <span class="mkey">Mouse</span> or <span class="mkey">Touch</span> to move</p>
          <div class="modern-actions">
            <button id="modern-start" class="modern-cta" type="button">Play</button>
            <button id="modern-title-switch" class="modern-secondary" type="button">Switch Mode</button>
          </div>
        </div>
      </div>

      <div id="modern-paused" class="modern-screen">
        <div class="modern-card">
          <h1>PAUSED</h1>
          <p>Press <span class="mkey">Esc</span> or <span class="mkey">P</span> to resume</p>
          <div class="modern-actions">
            <button id="modern-resume" class="modern-cta" type="button">Resume</button>
            <button id="modern-pause-switch" class="modern-secondary" type="button">Switch Mode</button>
          </div>
        </div>
      </div>

      <div id="modern-over" class="modern-screen">
        <div class="modern-card">
          <h1 id="modern-over-title">ALL CLEAR!</h1>
          <p id="modern-over-detail"></p>
          <p id="modern-over-best" class="mkey"></p>
          <div class="modern-actions">
            <button id="modern-again" class="modern-cta" type="button">Play Again</button>
            <button id="modern-over-switch" class="modern-secondary" type="button">Switch Mode</button>
          </div>
        </div>
      </div>

      <div id="modern-help" class="modern-screen">
        <div class="modern-card">
          <h1>CONTROLS</h1>
          <table class="modern-help-table">
            <tr><td class="mkey">← → / A D / Mouse / Touch</td><td>Move paddle</td></tr>
            <tr><td class="mkey">Space / Click / Tap</td><td>Start, launch ball, play again</td></tr>
            <tr><td class="mkey">Esc / P</td><td>Pause or resume</td></tr>
            <tr><td class="mkey">M</td><td>Sound on or off</td></tr>
            <tr><td class="mkey">?</td><td>Toggle controls</td></tr>
          </table>
          <div class="modern-actions">
            <button id="modern-help-close" class="modern-cta" type="button">Close</button>
          </div>
        </div>
      </div>
    </div>
  `;

  const host = root.querySelector<HTMLDivElement>("#modern-host")!;
  const scoreEl = root.querySelector("#modern-score")!;
  const bestEl = root.querySelector("#modern-best")!;
  const muteBtn = root.querySelector<HTMLButtonElement>("#modern-mute")!;
  const pauseBtn = root.querySelector<HTMLButtonElement>("#modern-pause-btn")!;
  const helpBtn = root.querySelector<HTMLButtonElement>("#modern-help-btn")!;
  const overTitleEl = root.querySelector("#modern-over-title")!;
  const overDetailEl = root.querySelector("#modern-over-detail")!;
  const overBestEl = root.querySelector("#modern-over-best")!;

  const screens: Record<"title" | "paused" | "over" | "help", HTMLElement> = {
    title: root.querySelector("#modern-title")!,
    paused: root.querySelector("#modern-paused")!,
    over: root.querySelector("#modern-over")!,
    help: root.querySelector("#modern-help")!,
  };

  const ac = new AbortController();
  const { signal } = ac;
  const timeouts: number[] = [];

  let renderer: THREE.WebGLRenderer;
  try {
    renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance" });
  } catch (error) {
    const msg = error instanceof Error ? error.message : "WebGL unavailable";
    host.innerHTML = "";
    screens.title.querySelector("h1")!.textContent = "NO WEBGL";
    screens.title.querySelector("p")!.textContent = `3D mode needs WebGL (${msg}). Try Retro '98 instead.`;
    root.querySelector<HTMLButtonElement>("#modern-start")!.hidden = true;
    root.querySelector("#modern-back")!.addEventListener("click", onBack, { signal });
    root.querySelector("#modern-title-switch")!.addEventListener("click", onBack, { signal });
    return {
      destroy() {
        ac.abort();
        root.innerHTML = "";
      },
    };
  }

  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.setSize(host.clientWidth || window.innerWidth, host.clientHeight || window.innerHeight);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  host.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(PALETTE.background);
  scene.fog = new THREE.Fog(PALETTE.background, 38, 90);

  const camera = new THREE.PerspectiveCamera(44, (host.clientWidth || window.innerWidth) / Math.max(1, host.clientHeight || window.innerHeight), 0.1, 200);
  scene.add(new THREE.HemisphereLight("#ffffff", PALETTE.background, 0.9));
  const sun = new THREE.DirectionalLight("#ffffff", 1.5);
  sun.position.set(6, 15, 8);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  Object.assign(sun.shadow.camera, { left: -20, right: 20, top: 20, bottom: -20, near: 1, far: 50 });
  scene.add(sun);

  const composer = new EffectComposer(renderer);
  composer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  composer.addPass(new RenderPass(scene, camera));
  const bloomPass = new UnrealBloomPass(
    new THREE.Vector2(host.clientWidth || window.innerWidth, host.clientHeight || window.innerHeight),
    0.42,
    0.55,
    0.72,
  );
  composer.addPass(bloomPass);
  composer.addPass(new OutputPass());

  function fitCamera() {
    const w = host.clientWidth || window.innerWidth;
    const h = Math.max(1, host.clientHeight || window.innerHeight);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    renderer.setSize(w, h);
    composer.setSize(w, h);
    bloomPass.setSize(w, h);

    const width = PLAY_W + 2.8;
    const depth = PLAY_D + 1.8;
    const tilt = 1.07;
    const target: [number, number, number] = [0, 0, -0.25];
    const margin = 0.91;
    const corners = [[-1, -1], [1, -1], [-1, 1], [1, 1]].map(
      ([x, z]) => new THREE.Vector3(target[0] + (x * width) / 2, target[1], target[2] + (z * depth) / 2),
    );
    const place = (distance: number) => {
      camera.position.set(target[0], target[1] + distance * Math.sin(tilt), target[2] + distance * Math.cos(tilt));
      camera.lookAt(...target);
      camera.updateMatrixWorld();
    };
    const fits = () => corners.every((corner) => {
      if (corner.clone().applyMatrix4(camera.matrixWorldInverse).z >= 0) return false;
      const p = corner.clone().project(camera);
      return Math.abs(p.x) <= margin && Math.abs(p.y) <= margin;
    });
    let near = 0.5;
    let far = 1000;
    for (let i = 0; i < 40; i++) {
      const distance = (near + far) / 2;
      place(distance);
      if (fits()) far = distance; else near = distance;
    }
    place(far);
  }

  // Audio synthesis
  let audio: AudioContext | null = null;
  function unlockSound() {
    try {
      audio ??= new AudioContext();
      if (audio.state !== "running") void audio.resume().catch(() => {});
    } catch {}
  }

  function sound(freq = 440, seconds = 0.1, type: OscillatorType = "square", slideTo = freq, volume = 0.15) {
    if (isMuted() || audio?.state !== "running") return;
    const t = audio.currentTime;
    const osc = audio.createOscillator();
    const gain = audio.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t);
    osc.frequency.exponentialRampToValueAtTime(Math.max(1, slideTo), t + seconds);
    gain.gain.setValueAtTime(volume, t);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + seconds);
    osc.connect(gain).connect(audio.destination);
    osc.start(t);
    osc.stop(t + seconds);
  }

  function noise(seconds = 0.15, volume = 0.2, tone = 2000) {
    if (isMuted() || audio?.state !== "running") return;
    const t = audio.currentTime;
    const buffer = audio.createBuffer(1, Math.ceil(audio.sampleRate * seconds), audio.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    const source = audio.createBufferSource();
    const filter = audio.createBiquadFilter();
    const gain = audio.createGain();
    source.buffer = buffer;
    filter.type = "lowpass";
    filter.frequency.value = tone;
    gain.gain.setValueAtTime(volume, t);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + seconds);
    source.connect(filter).connect(gain).connect(audio.destination);
    source.start(t);
  }

  // Build scene geometry & pools
  const outerFloor = new THREE.Mesh(
    new THREE.PlaneGeometry(120, 120),
    new THREE.MeshBasicMaterial({ color: PALETTE.background }),
  );
  outerFloor.rotation.x = -Math.PI / 2;
  outerFloor.position.y = -0.06;
  scene.add(outerFloor);

  const boardTex = makeBoardTexture();
  const boardMesh = new THREE.Mesh(
    new THREE.BoxGeometry(PLAY_W + 0.4, 0.12, PLAY_D + 0.6),
    new THREE.MeshStandardMaterial({ map: boardTex, roughness: 0.55, metalness: 0.08 }),
  );
  boardMesh.position.set(0, -0.06, 0.1);
  boardMesh.receiveShadow = true;
  scene.add(boardMesh);

  const shadows = new THREE.Mesh(
    new THREE.PlaneGeometry(PLAY_W + 4, PLAY_D + 4),
    new THREE.ShadowMaterial({ opacity: 0.34 }),
  );
  shadows.rotation.x = -Math.PI / 2;
  shadows.position.set(0, 0.008, 0);
  shadows.receiveShadow = true;
  scene.add(shadows);

  const railColor = mixPalette(PALETTE.foreground, PALETTE.background, 0.72);
  const railMat = new THREE.MeshStandardMaterial({ color: railColor, roughness: 0.36, metalness: 0.45 });
  const railThick = 0.52;
  const railH = 0.72;
  const sideGeo = makeBeveledBrickGeometry(railThick, PLAY_D + 0.8, railH);
  const topGeo = makeBeveledBrickGeometry(PLAY_W + railThick * 2 + 0.3, railThick, railH);

  const leftWall = new THREE.Mesh(sideGeo, railMat);
  leftWall.position.set(-HALF_W - railThick / 2, railH / 2 - 0.05, 0.05);
  leftWall.castShadow = true;
  leftWall.receiveShadow = true;
  scene.add(leftWall);

  const rightWall = new THREE.Mesh(sideGeo, railMat);
  rightWall.position.set(HALF_W + railThick / 2, railH / 2 - 0.05, 0.05);
  rightWall.castShadow = true;
  rightWall.receiveShadow = true;
  scene.add(rightWall);

  const topWall = new THREE.Mesh(topGeo, railMat);
  topWall.position.set(0, railH / 2 - 0.05, TOP_Z - railThick / 2);
  topWall.castShadow = true;
  topWall.receiveShadow = true;
  scene.add(topWall);

  const wallStripMats: Record<"left" | "right" | "top", THREE.MeshStandardMaterial> = {} as Record<"left" | "right" | "top", THREE.MeshStandardMaterial>;
  const makeStrip = (w: number, h: number, d: number, x: number, y: number, z: number, key: "left" | "right" | "top") => {
    const mat = new THREE.MeshStandardMaterial({
      color: PALETTE.accent,
      emissive: PALETTE.accent,
      emissiveIntensity: 0.55,
      roughness: 0.25,
    });
    wallStripMats[key] = mat;
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    mesh.position.set(x, y, z);
    scene.add(mesh);
  };
  makeStrip(0.08, 0.14, PLAY_D + 0.1, -HALF_W - 0.02, 0.42, 0, "left");
  makeStrip(0.08, 0.14, PLAY_D + 0.1, HALF_W + 0.02, 0.42, 0, "right");
  makeStrip(PLAY_W + 0.1, 0.14, 0.08, 0, 0.42, TOP_Z - 0.02, "top");

  const cornerPylons: { mesh: THREE.Mesh; mat: THREE.MeshStandardMaterial }[] = [];
  const pylonGeo = new THREE.CylinderGeometry(0.42, 0.48, 0.92, 16);
  const capGeo = new THREE.CylinderGeometry(0.32, 0.36, 0.74, 16);
  for (let i = 0; i < 2; i++) {
    const sx = i === 0 ? -1 : 1;
    const pylonMat = new THREE.MeshStandardMaterial({
      color: PALETTE.cyan,
      emissive: PALETTE.cyan,
      emissiveIntensity: 0.65,
      roughness: 0.25,
      metalness: 0.3,
    });
    const pylon = new THREE.Mesh(pylonGeo, pylonMat);
    pylon.position.set(sx * (HALF_W + railThick / 2), 0.42, TOP_Z - railThick / 2);
    pylon.castShadow = true;
    scene.add(pylon);
    cornerPylons.push({ mesh: pylon, mat: pylonMat });

    const footCap = new THREE.Mesh(capGeo, railMat);
    footCap.position.set(sx * (HALF_W + railThick / 2), 0.32, BOTTOM_Z + 0.45);
    footCap.castShadow = true;
    scene.add(footCap);
  }

  const reserveOrbs: THREE.Mesh[] = [];
  const dockSocketGeo = new THREE.TorusGeometry(0.28, 0.06, 10, 20);
  const reserveOrbGeo = new THREE.SphereGeometry(0.22, 16, 16);
  for (let i = 0; i < MAX_LIVES; i++) {
    const z = BOTTOM_Z - 0.5 - i * 0.88;
    const x = -HALF_W - 1.15;
    const socket = new THREE.Mesh(dockSocketGeo, railMat);
    socket.rotation.x = Math.PI / 2;
    socket.position.set(x, 0.08, z);
    scene.add(socket);

    const mat = new THREE.MeshStandardMaterial({
      color: PALETTE.accent,
      emissive: PALETTE.accent,
      emissiveIntensity: 0.9,
      roughness: 0.2,
    });
    const orb = new THREE.Mesh(reserveOrbGeo, mat);
    orb.position.set(x, 0.28, z);
    orb.castShadow = true;
    scene.add(orb);
    reserveOrbs.push(orb);
  }

  // Sculpted Vaus Paddle
  const paddleGroup = new THREE.Group();
  const bodyMesh = new THREE.Mesh(
    makeBeveledBrickGeometry(PADDLE_W - 0.65, PADDLE_D, PADDLE_H),
    new THREE.MeshStandardMaterial({
      color: mixPalette(PALETTE.foreground, PALETTE.accent, 0.22),
      roughness: 0.28,
      metalness: 0.45,
    }),
  );
  bodyMesh.castShadow = true;
  paddleGroup.add(bodyMesh);

  const paddleCoreMat = new THREE.MeshStandardMaterial({
    color: PALETTE.accent,
    emissive: PALETTE.accent,
    emissiveIntensity: 1.0,
    roughness: 0.2,
  });
  const coreMesh = new THREE.Mesh(new THREE.BoxGeometry(PADDLE_W - 1.25, 0.16, 0.24), paddleCoreMat);
  coreMesh.position.set(0, 0.19, -0.02);
  paddleGroup.add(coreMesh);

  const paddleCapMat = new THREE.MeshStandardMaterial({
    color: PALETTE.orange,
    emissive: PALETTE.orange,
    emissiveIntensity: 0.75,
    roughness: 0.25,
    metalness: 0.2,
  });
  const capCapsuleGeo = new THREE.CapsuleGeometry(PADDLE_D * 0.44, 0.12, 8, 16);
  for (const sx of [-1, 1]) {
    const cap = new THREE.Mesh(capCapsuleGeo, paddleCapMat);
    cap.rotation.z = Math.PI / 2;
    cap.position.set(sx * (PADDLE_HW - 0.34), 0, 0);
    cap.castShadow = true;
    paddleGroup.add(cap);
  }

  const paddleGlowBar = new THREE.Mesh(new THREE.BoxGeometry(PADDLE_W * 0.55, 0.1, 0.1), paddleCoreMat);
  paddleGlowBar.position.set(0, -0.04, PADDLE_HD + 0.03);
  paddleGroup.add(paddleGlowBar);
  paddleGroup.position.set(0, PADDLE_H / 2 + 0.08, PADDLE_Z);
  scene.add(paddleGroup);

  // Bricks
  const brickGeo = makeBeveledBrickGeometry(BRICK_W, BRICK_D, BRICK_H);
  const totalGridW = (COLS - 1) * (BRICK_W + BRICK_GAP_X);
  const rowTextures = ROW_KEYS.map((key, r) => makeBrickTexture(PALETTE[key], r));
  const bricks: BrickItem[] = [];
  for (let r = 0; r < ROWS; r++) {
    const hex = PALETTE[ROW_KEYS[r]];
    for (let c = 0; c < COLS; c++) {
      const mat = new THREE.MeshStandardMaterial({
        map: rowTextures[r],
        color: "#ffffff",
        emissive: hex,
        emissiveIntensity: 0.22,
        roughness: 0.26,
        metalness: 0.12,
      });
      const mesh = new THREE.Mesh(brickGeo, mat);
      const bx = -totalGridW / 2 + c * (BRICK_W + BRICK_GAP_X);
      const bz = BRICK_START_Z + r * (BRICK_D + BRICK_GAP_Z);
      mesh.position.set(bx, BRICK_H / 2 + 0.05, bz);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      scene.add(mesh);
      bricks.push({
        mesh,
        mat,
        row: r,
        col: c,
        x: bx,
        z: bz,
        baseY: BRICK_H / 2 + 0.05,
        color: new THREE.Color(hex),
        alive: true,
        spawnDelay: r * 0.065 + c * 0.025,
        jolt: 0,
      });
    }
  }

  // Launch chevrons
  const launchCueGroup = new THREE.Group();
  const launchCueMats: THREE.MeshBasicMaterial[] = [];
  const chevronGeo = new THREE.ConeGeometry(0.16, 0.34, 4);
  chevronGeo.rotateX(-Math.PI / 2);
  for (let i = 0; i < 3; i++) {
    const mat = new THREE.MeshBasicMaterial({
      color: PALETTE.accent,
      transparent: true,
      opacity: 0.7 - i * 0.18,
      depthWrite: false,
    });
    const m = new THREE.Mesh(chevronGeo, mat);
    m.position.set(0, BALL_Y, -0.75 - i * 0.55);
    launchCueGroup.add(m);
    launchCueMats.push(mat);
  }
  scene.add(launchCueGroup);

  const ballGroundMat = new THREE.MeshBasicMaterial({
    color: PALETTE.accent,
    transparent: true,
    opacity: 0.32,
    depthWrite: false,
  });
  const ballGroundGlow = new THREE.Mesh(new THREE.CircleGeometry(BALL_R * 1.45, 24), ballGroundMat);
  ballGroundGlow.rotation.x = -Math.PI / 2;
  ballGroundGlow.position.y = 0.02;
  scene.add(ballGroundGlow);

  const ballGroup = new THREE.Group();
  const ballCoreMat = new THREE.MeshStandardMaterial({
    color: "#ffffff",
    emissive: PALETTE.yellow,
    emissiveIntensity: 1.4,
    roughness: 0.12,
    metalness: 0.1,
  });
  const ballCoreMesh = new THREE.Mesh(new THREE.SphereGeometry(BALL_R, 24, 24), ballCoreMat);
  ballCoreMesh.castShadow = true;
  ballGroup.add(ballCoreMesh);

  const ballHaloMat = new THREE.MeshBasicMaterial({
    color: PALETTE.accent,
    transparent: true,
    opacity: 0.45,
  });
  const ballHaloMesh = new THREE.Mesh(new THREE.TorusGeometry(BALL_R * 1.26, 0.04, 10, 24), ballHaloMat);
  ballHaloMesh.rotation.x = Math.PI / 2;
  ballGroup.add(ballHaloMesh);

  const ballLight = new THREE.PointLight(PALETTE.accent, 2.2, 8, 0);
  ballLight.position.set(0, 0.35, 0);
  ballGroup.add(ballLight);
  scene.add(ballGroup);

  // Trail pool
  const trailMeshes: { mesh: THREE.Mesh; mat: THREE.MeshBasicMaterial; baseScale: number }[] = [];
  const trailHistory: { x: number; z: number }[] = [];
  const trailGeo = new THREE.SphereGeometry(BALL_R * 0.85, 12, 12);
  for (let i = 0; i < TRAIL_COUNT; i++) {
    const t = 1 - i / TRAIL_COUNT;
    const mat = new THREE.MeshBasicMaterial({
      color: PALETTE.accent,
      transparent: true,
      opacity: t * 0.45,
      depthWrite: false,
    });
    const m = new THREE.Mesh(trailGeo, mat);
    m.visible = false;
    scene.add(m);
    trailMeshes.push({ mesh: m, mat, baseScale: 0.25 + 0.72 * t });
  }

  // Shard pool
  const shards: ShardItem[] = [];
  const shardGeo = new THREE.BoxGeometry(0.32, 0.24, 0.28);
  for (let i = 0; i < SHARD_POOL; i++) {
    const mat = new THREE.MeshStandardMaterial({
      color: PALETTE.accent,
      emissive: PALETTE.accent,
      emissiveIntensity: 0.45,
      roughness: 0.3,
    });
    const mesh = new THREE.Mesh(shardGeo, mat);
    mesh.visible = false;
    mesh.castShadow = true;
    scene.add(mesh);
    shards.push({
      mesh, mat, active: false,
      x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, rx: 0, ry: 0, rz: 0,
      life: 0, maxLife: 0.6,
    });
  }

  // Shockwave rings pool
  const rings: RingItem[] = [];
  const ringGeo = new THREE.RingGeometry(0.28, 0.42, 28);
  ringGeo.rotateX(-Math.PI / 2);
  for (let i = 0; i < RING_POOL; i++) {
    const mat = new THREE.MeshBasicMaterial({
      color: PALETTE.accent,
      transparent: true,
      opacity: 0,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const mesh = new THREE.Mesh(ringGeo, mat);
    mesh.visible = false;
    scene.add(mesh);
    rings.push({ mesh, mat, active: false, life: 0, maxLife: 0.42, maxScale: 3.0 });
  }

  // Spark particles
  const sparkPos = new Float32Array(SPARK_COUNT * 3);
  const sparkCol = new Float32Array(SPARK_COUNT * 3);
  const sparkGeo = new THREE.BufferGeometry();
  sparkGeo.setAttribute("position", new THREE.BufferAttribute(sparkPos, 3));
  sparkGeo.setAttribute("color", new THREE.BufferAttribute(sparkCol, 3));
  const sparkPoints = new THREE.Points(sparkGeo, new THREE.PointsMaterial({
    size: 0.30,
    vertexColors: true,
    transparent: true,
    opacity: 0.95,
    depthWrite: false,
  }));
  sparkPoints.frustumCulled = false;
  scene.add(sparkPoints);
  const sparkData: SparkItem[] = [];
  for (let i = 0; i < SPARK_COUNT; i++) {
    sparkData.push({ active: false, x: 0, y: -50, z: 0, vx: 0, vy: 0, vz: 0, life: 0, maxLife: 0.5, r: 1, g: 1, b: 1 });
    sparkPos[i * 3 + 1] = -50;
  }

  // Ambient floating dust motes
  const ambientPos = new Float32Array(AMBIENT_COUNT * 3);
  const ambientPhases: number[] = [];
  const ambientGeo = new THREE.BufferGeometry();
  for (let i = 0; i < AMBIENT_COUNT; i++) {
    ambientPos[i * 3] = (Math.random() * 2 - 1) * (HALF_W + 7);
    ambientPos[i * 3 + 1] = 0.4 + Math.random() * 4.5;
    ambientPos[i * 3 + 2] = (Math.random() * 2 - 1) * (PLAY_D / 2 + 5);
    ambientPhases.push(Math.random() * Math.PI * 2);
  }
  ambientGeo.setAttribute("position", new THREE.BufferAttribute(ambientPos, 3));
  const ambientPoints = new THREE.Points(ambientGeo, new THREE.PointsMaterial({
    color: PALETTE.accent,
    size: 0.14,
    transparent: true,
    opacity: 0.38,
    depthWrite: false,
  }));
  scene.add(ambientPoints);

  // Gameplay state
  let state: ModernState = "title";
  let helpFrom: ModernState = "title";
  let score = 0;
  let best = loadBest();
  let shake = 0;
  let paddleX = 0;
  let paddleTargetX = 0;
  let paddleVelX = 0;
  let paddleRecoil = 0;
  let paddleFlash = 0;
  let inputMode: "keyboard" | "mouse" = "keyboard";
  let lastPointerX = 0;
  let lastPointerY = 0;
  let ballX = 0;
  let ballZ = PADDLE_Z - PADDLE_HD - BALL_R - 0.08;
  let ballVx = 0;
  let ballVz = 0;
  let ballSpeed = BASE_SPEED;
  let ballStuck = true;
  let launchTimer = 0;
  let ballSquash = 0;
  const ballTint = new THREE.Color(PALETTE.accent);
  const ballTargetTint = new THREE.Color(PALETTE.accent);
  let lives = MAX_LIVES;
  let bricksLeft = TOTAL_BRICKS;
  let combo = 0;
  let roundTime = 0;
  let animTime = 0;
  let winCelebrateTimer = 0;
  const wallFlash = { left: 0, right: 0, top: 0 };
  const cornerFlash = [0, 0];

  bestEl.textContent = best === null ? "—" : String(best);

  // Input state
  const held = new Set<string>();
  const pressed = new Set<string>();
  const stepPressed = new Set<string>();
  const clicks = new Set<number>();
  const stepClicks = new Set<number>();
  let inStep = false;
  const pointer = new THREE.Vector2();
  const raycaster = new THREE.Raycaster();
  const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  const planeHit = new THREE.Vector3();

  const ACTIONS = {
    left: ["ArrowLeft", "KeyA"],
    right: ["ArrowRight", "KeyD"],
    action: ["Space", "Enter"],
    pause: ["Escape", "KeyP"],
    mute: ["KeyM"],
    help: ["Slash"],
  } as const;
  type ActionName = keyof typeof ACTIONS;

  const isHeld = (action: ActionName) => ACTIONS[action].some((code) => held.has(code));
  const wasPressed = (action: ActionName) => ACTIONS[action].some((code) => (inStep ? stepPressed : pressed).has(code));
  const wasClicked = (button = 0) => (inStep ? stepClicks : clicks).has(button);

  function pickPlane(): THREE.Vector3 | null {
    raycaster.setFromCamera(pointer, camera);
    return raycaster.ray.intersectPlane(plane, planeHit);
  }

  function setPointerFromEvent(event: PointerEvent) {
    const rect = renderer.domElement.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    pointer.set(
      ((event.clientX - rect.left) / rect.width) * 2 - 1,
      -((event.clientY - rect.top) / rect.height) * 2 + 1,
    );
  }

  function show(next: ModernState) {
    state = next;
    screens.title.classList.toggle("show", next === "title");
    screens.paused.classList.toggle("show", next === "paused");
    screens.over.classList.toggle("show", next === "over" || next === "won");
    screens.help.classList.toggle("show", next === "help");
    pauseBtn.textContent = next === "paused" ? "Resume" : "Pause";
    if (next === "playing") gameplayStart();
    else gameplayStop();
  }

  function spawnShards(x: number, y: number, z: number, color: THREE.Color, count = 7) {
    let spawned = 0;
    for (const s of shards) {
      if (s.active) continue;
      s.active = true;
      const angle = Math.random() * Math.PI * 2;
      const spd = 2.5 + Math.random() * 5.2;
      s.x = x + (Math.random() - 0.5) * 0.7;
      s.y = y + Math.random() * 0.2;
      s.z = z + (Math.random() - 0.5) * 0.35;
      s.vx = Math.cos(angle) * spd;
      s.vy = 4.2 + Math.random() * 4.5;
      s.vz = Math.sin(angle) * spd;
      s.rx = (Math.random() - 0.5) * 14;
      s.ry = (Math.random() - 0.5) * 14;
      s.rz = (Math.random() - 0.5) * 14;
      s.maxLife = 0.48 + Math.random() * 0.32;
      s.life = s.maxLife;
      s.mat.color.copy(color);
      s.mat.emissive.copy(color);
      s.mesh.position.set(s.x, s.y, s.z);
      s.mesh.rotation.set(Math.random() * 6, Math.random() * 6, Math.random() * 6);
      s.mesh.scale.setScalar(1);
      s.mesh.visible = true;
      if (++spawned >= count) break;
    }
  }

  function spawnRing(x: number, y: number, z: number, color: THREE.Color, maxScale = 2.6, maxLife = 0.38) {
    for (const r of rings) {
      if (r.active) continue;
      r.active = true;
      r.life = maxLife;
      r.maxLife = maxLife;
      r.maxScale = maxScale;
      r.mat.color.copy(color);
      r.mat.opacity = 0.85;
      r.mesh.position.set(x, y, z);
      r.mesh.scale.setScalar(0.35);
      r.mesh.visible = true;
      break;
    }
  }

  function spawnSparks(x: number, y: number, z: number, color: THREE.Color, count = 16, speedScale = 1) {
    let spawned = 0;
    for (let i = 0; i < SPARK_COUNT; i++) {
      const p = sparkData[i];
      if (p.active) continue;
      p.active = true;
      const angle = Math.random() * Math.PI * 2;
      const spd = (2.4 + Math.random() * 6.5) * speedScale;
      p.x = x; p.y = y; p.z = z;
      p.vx = Math.cos(angle) * spd;
      p.vy = (2.5 + Math.random() * 4.5) * speedScale;
      p.vz = Math.sin(angle) * spd;
      p.maxLife = 0.35 + Math.random() * 0.35;
      p.life = p.maxLife;
      p.r = color.r; p.g = color.g; p.b = color.b;
      if (++spawned >= count) break;
    }
  }

  function dockBallOnPaddle(waitSeconds: number) {
    ballStuck = true;
    launchTimer = waitSeconds;
    ballX = paddleX;
    ballZ = PADDLE_Z - PADDLE_HD - BALL_R - 0.08;
    ballVx = 0;
    ballVz = 0;
    combo = 0;
    trailHistory.length = 0;
    for (const tr of trailMeshes) tr.mesh.visible = false;
  }

  function launchBall() {
    if (!ballStuck) return;
    ballStuck = false;
    const bias = THREE.MathUtils.clamp(paddleVelX * 0.035, -0.35, 0.35);
    const angle = bias + (Math.random() * 2 - 1) * 0.38;
    ballVx = Math.sin(angle) * ballSpeed;
    ballVz = -Math.cos(angle) * ballSpeed;
    paddleRecoil = 0.35;
    paddleFlash = 0.8;
    ballSquash = 0.35;
    sound(360, 0.11, "triangle", 680, 0.14);
    spawnRing(ballX, 0.12, ballZ, ballTint, 2.0, 0.32);
  }

  function reset() {
    paddleX = 0;
    paddleTargetX = 0;
    paddleVelX = 0;
    paddleRecoil = 0;
    paddleFlash = 0;
    paddleGroup.position.set(0, PADDLE_H / 2 + 0.08, PADDLE_Z);
    paddleGroup.rotation.set(0, 0, 0);
    paddleGroup.scale.set(1, 1, 1);

    inputMode = "keyboard";
    lastPointerX = pointer.x;
    lastPointerY = pointer.y;

    lives = MAX_LIVES;
    bricksLeft = TOTAL_BRICKS;
    score = 0;
    combo = 0;
    roundTime = 0;
    winCelebrateTimer = 0;
    ballSpeed = BASE_SPEED;
    ballSquash = 0;
    ballTint.set(PALETTE.accent);
    ballTargetTint.set(PALETTE.accent);
    wallFlash.left = wallFlash.right = wallFlash.top = 0;
    cornerFlash[0] = cornerFlash[1] = 0;

    for (const b of bricks) {
      b.alive = true;
      b.jolt = 0;
      b.mesh.visible = true;
      b.mesh.position.set(b.x, b.baseY, b.z);
      b.mesh.scale.setScalar(state === "title" ? 1 : 0.001);
    }
    for (const s of shards) { s.active = false; s.mesh.visible = false; }
    for (const r of rings) { r.active = false; r.mesh.visible = false; }
    for (let i = 0; i < SPARK_COUNT; i++) { sparkData[i].active = false; sparkPos[i * 3 + 1] = -50; }
    sparkPoints.geometry.attributes.position.needsUpdate = true;

    dockBallOnPaddle(0.75);
  }

  function startRound() {
    unlockSound();
    reset();
    stepPressed.clear();
    stepClicks.clear();
    show("playing");
    sound(440, 0.12, "square", 880);
  }

  function endRound(won: boolean, title: string, detail: string) {
    if (state !== "playing") return;
    const isBest = score > (best ?? 0);
    if (isBest) {
      best = score;
      saveBest(best);
      bestEl.textContent = String(best);
    }
    overTitleEl.textContent = title;
    overDetailEl.textContent = detail;
    overBestEl.textContent = isBest ? "New best!" : "";
    if (won) happytime();
    show(won ? "won" : "over");
  }

  function joltNeighbors(hitBrick: BrickItem) {
    for (const b of bricks) {
      if (!b.alive) continue;
      const dist = Math.hypot(b.col - hitBrick.col, b.row - hitBrick.row);
      if (dist > 0 && dist <= 1.6) b.jolt = Math.max(b.jolt, 0.38 / dist);
    }
  }

  function stepBall(dt: number): boolean {
    ballX += ballVx * dt;
    ballZ += ballVz * dt;

    if (ballX - BALL_R < -HALF_W) {
      ballX = -HALF_W + BALL_R;
      ballVx = Math.abs(ballVx);
      wallFlash.left = 1;
      if (ballZ < TOP_Z + 1.4) cornerFlash[0] = 1;
      ballSquash = 0.28;
      sound(260, 0.06, "sine", 320, 0.09);
      spawnSparks(-HALF_W + 0.05, BALL_Y, ballZ, ballTint, 7, 0.7);
    } else if (ballX + BALL_R > HALF_W) {
      ballX = HALF_W - BALL_R;
      ballVx = -Math.abs(ballVx);
      wallFlash.right = 1;
      if (ballZ < TOP_Z + 1.4) cornerFlash[1] = 1;
      ballSquash = 0.28;
      sound(260, 0.06, "sine", 320, 0.09);
      spawnSparks(HALF_W - 0.05, BALL_Y, ballZ, ballTint, 7, 0.7);
    }

    if (ballZ - BALL_R < TOP_Z) {
      ballZ = TOP_Z + BALL_R;
      ballVz = Math.abs(ballVz);
      wallFlash.top = 1;
      if (ballX < -HALF_W + 1.4) cornerFlash[0] = 1;
      if (ballX > HALF_W - 1.4) cornerFlash[1] = 1;
      ballSquash = 0.28;
      sound(300, 0.06, "sine", 360, 0.09);
      spawnSparks(ballX, BALL_Y, TOP_Z + 0.05, ballTint, 7, 0.7);
    }

    if (ballVz > 0) {
      const padTop = PADDLE_Z - PADDLE_HD;
      const padBot = PADDLE_Z + PADDLE_HD;
      if (
        ballZ + BALL_R >= padTop &&
        ballZ - BALL_R <= padBot &&
        Math.abs(ballX - paddleX) <= PADDLE_HW + BALL_R * 0.85
      ) {
        ballZ = padTop - BALL_R - 0.01;
        const offset = THREE.MathUtils.clamp((ballX - paddleX) / (PADDLE_HW + 0.25), -1, 1);
        const spin = THREE.MathUtils.clamp(paddleVelX / PADDLE_SPEED, -1, 1) * 0.14;
        const angle = THREE.MathUtils.clamp(offset * 1.02 + spin, -1.08, 1.08);
        ballVx = Math.sin(angle) * ballSpeed;
        ballVz = -Math.cos(angle) * ballSpeed;
        combo = 0;
        paddleRecoil = 0.42;
        paddleFlash = 1.0;
        ballSquash = 0.36;
        ballTargetTint.set(PALETTE.accent);
        shake = Math.max(shake, 0.08);
        sound(320, 0.08, "triangle", 490, 0.14);
        noise(0.05, 0.08, 1400);
        spawnRing(ballX, 0.1, padTop, _tmpColor.set(PALETTE.accent), 2.0, 0.32);
        spawnSparks(ballX, BALL_Y, padTop, _tmpColor.set(PALETTE.accent), 10, 0.85);
      }
    }

    const bhw = BRICK_W / 2;
    const bhd = BRICK_D / 2;
    let bestBrick: BrickItem | null = null;
    let bestDistSq = BALL_R * BALL_R;
    let bestCx = 0;
    let bestCz = 0;
    for (const b of bricks) {
      if (!b.alive) continue;
      const cx = THREE.MathUtils.clamp(ballX, b.x - bhw, b.x + bhw);
      const cz = THREE.MathUtils.clamp(ballZ, b.z - bhd, b.z + bhd);
      const dx = ballX - cx;
      const dz = ballZ - cz;
      const d2 = dx * dx + dz * dz;
      if (d2 < bestDistSq) {
        bestDistSq = d2;
        bestBrick = b;
        bestCx = cx;
        bestCz = cz;
      }
    }

    if (bestBrick) {
      const dx = ballX - bestCx;
      const dz = ballZ - bestCz;
      if (Math.abs(dx) > Math.abs(dz)) {
        ballVx = dx >= 0 ? Math.abs(ballVx) : -Math.abs(ballVx);
        ballX = bestCx + (dx >= 0 ? BALL_R + 0.01 : -BALL_R - 0.01);
      } else {
        ballVz = dz >= 0 ? Math.abs(ballVz) : -Math.abs(ballVz);
        ballZ = bestCz + (dz >= 0 ? BALL_R + 0.01 : -BALL_R - 0.01);
      }

      const minVz = ballSpeed * 0.28;
      if (Math.abs(ballVz) < minVz) {
        ballVz = (ballVz >= 0 ? 1 : -1) * minVz;
        const len = Math.hypot(ballVx, ballVz);
        ballVx = (ballVx / len) * ballSpeed;
        ballVz = (ballVz / len) * ballSpeed;
      }

      bestBrick.alive = false;
      bestBrick.mesh.visible = false;
      bricksLeft--;
      score = TOTAL_BRICKS - bricksLeft;
      ballSpeed = BASE_SPEED + (score / TOTAL_BRICKS) * (MAX_SPEED - BASE_SPEED);
      const curLen = Math.hypot(ballVx, ballVz) || 1;
      ballVx = (ballVx / curLen) * ballSpeed;
      ballVz = (ballVz / curLen) * ballSpeed;

      ballSquash = 0.34;
      ballTargetTint.copy(bestBrick.color);
      shake = Math.max(shake, 0.14);
      joltNeighbors(bestBrick);

      spawnShards(bestBrick.x, bestBrick.baseY + 0.08, bestBrick.z, bestBrick.color, 7);
      spawnRing(bestBrick.x, 0.14, bestBrick.z, bestBrick.color, 2.7, 0.4);
      spawnSparks(bestBrick.x, BALL_Y, bestBrick.z, bestBrick.color, 18, 1.0);

      const freq = CHIME_SCALE[Math.min(combo, CHIME_SCALE.length - 1)];
      combo++;
      sound(freq, 0.13, "triangle", freq * 1.06, 0.15);
      sound(freq * 2, 0.08, "sine", freq * 2.02, 0.05);
      noise(0.06, 0.09, 2600);

      if (bricksLeft <= 0) {
        winCelebrateTimer = 3.0;
        shake = 0.25;
        sound(523.25, 0.22, "triangle", 523.25, 0.14);
        timeouts.push(window.setTimeout(() => sound(659.25, 0.24, "triangle", 659.25, 0.14), 85));
        timeouts.push(window.setTimeout(() => sound(783.99, 0.28, "triangle", 783.99, 0.14), 170));
        timeouts.push(window.setTimeout(() => sound(1046.5, 0.42, "sine", 1046.5, 0.16), 260));
        for (let i = 0; i < 4; i++) {
          const fx = (Math.random() * 2 - 1) * (HALF_W - 2);
          const fz = -5 + Math.random() * 6;
          const c = new THREE.Color(PALETTE[ROW_KEYS[i % ROW_KEYS.length]]);
          spawnRing(fx, 0.2, fz, c, 4.2, 0.65);
          spawnSparks(fx, 1.0, fz, c, 24, 1.35);
        }
        endRound(true, "ALL CLEAR!", "Every neon brick smashed!");
        return true;
      }
    }

    if (ballZ - BALL_R > BOTTOM_Z + 1.0) {
      lives--;
      shake = 0.28;
      noise(0.2, 0.14, 700);
      sound(240, 0.22, "sine", 120, 0.14);
      if (lives <= 0) {
        endRound(false, "ALL OUT", `Cleared ${score} of ${TOTAL_BRICKS} bricks`);
        return true;
      }
      dockBallOnPaddle(1.1);
      return true;
    }

    return false;
  }

  function update(dt: number) {
    roundTime += dt;
    const move = (isHeld("right") ? 1 : 0) - (isHeld("left") ? 1 : 0);
    const pointerMoved = Math.abs(pointer.x - lastPointerX) > 0.002 || Math.abs(pointer.y - lastPointerY) > 0.002;
    if (move !== 0) inputMode = "keyboard";
    else if (pointerMoved) inputMode = "mouse";
    lastPointerX = pointer.x;
    lastPointerY = pointer.y;

    const limitX = HALF_W - PADDLE_HW - 0.12;
    const prevPaddleX = paddleX;

    if (inputMode === "mouse") {
      const hit = pickPlane();
      if (hit) paddleTargetX = THREE.MathUtils.clamp(hit.x, -limitX, limitX);
      paddleX = THREE.MathUtils.damp(paddleX, paddleTargetX, 24, dt);
    } else {
      paddleTargetX = THREE.MathUtils.clamp(paddleX + move * PADDLE_SPEED * dt, -limitX, limitX);
      paddleX = THREE.MathUtils.damp(paddleX, paddleTargetX, 26, dt);
    }
    paddleVelX = (paddleX - prevPaddleX) / dt;

    if (ballStuck) {
      ballX = paddleX;
      ballZ = PADDLE_Z - PADDLE_HD - BALL_R - 0.08;
      launchTimer -= dt;
      if (wasPressed("action") || wasClicked(0) || launchTimer <= 0) launchBall();
    } else {
      const subDt = dt / 2;
      for (let s = 0; s < 2 && state === "playing"; s++) {
        if (stepBall(subDt)) break;
      }
    }
  }

  function draw(dt: number) {
    if (state !== "paused") animTime += dt;

    paddleRecoil = THREE.MathUtils.damp(paddleRecoil, 0, 14, dt);
    paddleFlash = THREE.MathUtils.damp(paddleFlash, 0, 10, dt);
    const hoverY = Math.sin(animTime * 3.4) * 0.03;
    paddleGroup.position.x = paddleX;
    paddleGroup.position.y = PADDLE_H / 2 + 0.08 + hoverY;
    paddleGroup.position.z = PADDLE_Z + paddleRecoil * 0.32;
    paddleGroup.rotation.z = THREE.MathUtils.damp(
      paddleGroup.rotation.z,
      THREE.MathUtils.clamp(-paddleVelX * 0.016, -0.22, 0.22),
      14,
      dt,
    );
    paddleGroup.scale.set(1 + paddleRecoil * 0.14, 1 - paddleRecoil * 0.18, 1 - paddleRecoil * 0.22);
    paddleCoreMat.emissiveIntensity = 0.95 + paddleFlash * 1.5;
    paddleCapMat.emissiveIntensity = 0.7 + paddleFlash * 0.7;

    for (const b of bricks) {
      if (!b.alive) continue;
      b.jolt = THREE.MathUtils.damp(b.jolt, 0, 14, dt);
      const wave = Math.sin(animTime * 2.2 - b.col * 0.45 - b.row * 0.55);
      if (state === "title") {
        b.mesh.scale.setScalar(1);
        b.mesh.position.y = b.baseY + wave * 0.035;
      } else {
        const t = THREE.MathUtils.clamp((roundTime - b.spawnDelay) / 0.36, 0, 1);
        let s = 1;
        if (t < 1) {
          const inv = 1 - t;
          s = t === 0 ? 0.001 : 1 - Math.pow(inv, 3) * Math.cos(t * Math.PI * 1.5);
        }
        b.mesh.scale.setScalar(Math.max(0.001, s));
        b.mesh.position.y = b.baseY + (1 - Math.min(1, t)) * 0.8 + wave * 0.025 + b.jolt * 0.35;
      }
      b.mat.emissiveIntensity = 0.22 + (wave * 0.5 + 0.5) * 0.12 + b.jolt * 0.6;
    }

    for (const key of ["left", "right", "top"] as const) {
      wallFlash[key] = THREE.MathUtils.damp(wallFlash[key], 0, 9, dt);
      wallStripMats[key].emissiveIntensity = 0.52 + wallFlash[key] * 1.7;
    }
    for (let i = 0; i < 2; i++) {
      cornerFlash[i] = THREE.MathUtils.damp(cornerFlash[i], 0, 8, dt);
      cornerPylons[i].mat.emissiveIntensity = 0.65 + cornerFlash[i] * 1.6;
      const sc = 1 + cornerFlash[i] * 0.18;
      cornerPylons[i].mesh.scale.set(sc, 1 + cornerFlash[i] * 0.25, sc);
    }

    for (let i = 0; i < MAX_LIVES; i++) {
      const active = i < lives;
      const targetScale = active ? 1 + Math.sin(animTime * 3.5 + i) * 0.07 : 0.001;
      const nextScale = THREE.MathUtils.damp(reserveOrbs[i].scale.x, targetScale, 12, dt);
      reserveOrbs[i].scale.setScalar(Math.max(0.001, nextScale));
      reserveOrbs[i].visible = nextScale > 0.02;
      reserveOrbs[i].position.y = 0.28 + Math.sin(animTime * 2.8 + i * 1.1) * 0.04;
    }

    ballSquash = THREE.MathUtils.damp(ballSquash, 0, 14, dt);
    ballTint.lerp(ballTargetTint, Math.min(1, dt * 8));
    ballHaloMat.color.copy(ballTint);
    ballLight.color.copy(ballTint);
    ballCoreMat.emissive.copy(ballTint).lerp(_white, 0.35);

    const readyPulse = ballStuck ? Math.sin(animTime * 10) * 0.08 : 0;
    ballGroup.position.set(ballX, BALL_Y + (ballStuck ? Math.abs(readyPulse) * 0.35 : 0), ballZ);
    ballGroup.visible = lives > 0 && state !== "won";

    ballGroundGlow.visible = ballGroup.visible;
    ballGroundGlow.position.set(ballX, 0.02, ballZ);
    ballGroundMat.color.copy(ballTint);

    launchCueGroup.visible = ballGroup.visible && ballStuck && state === "playing";
    if (launchCueGroup.visible) {
      launchCueGroup.position.set(ballX, 0, ballZ);
      const wave = (animTime * 3.5) % 1;
      for (let i = 0; i < launchCueMats.length; i++) {
        launchCueGroup.children[i].position.z = -0.75 - i * 0.52 - wave * 0.35;
        launchCueMats[i].opacity = Math.max(0.1, (0.8 - i * 0.22) * (1 - wave * 0.35));
      }
    }

    if (!ballStuck) {
      ballCoreMesh.rotation.y = Math.atan2(ballVx, ballVz);
      const stretch = 1 + 0.12 - ballSquash * 0.35;
      const squeeze = 1 / Math.sqrt(Math.max(0.5, stretch));
      ballCoreMesh.scale.set(squeeze, squeeze, stretch);
      ballHaloMesh.rotation.z = animTime * 4;
      ballHaloMesh.scale.setScalar(1 + ballSquash * 0.45);
    } else {
      ballCoreMesh.rotation.set(0, 0, 0);
      ballCoreMesh.scale.setScalar(1 + readyPulse);
      ballHaloMesh.scale.setScalar(1.08 + Math.sin(animTime * 8) * 0.14);
    }

    if (state === "playing" && !ballStuck) {
      trailHistory.unshift({ x: ballX, z: ballZ });
      if (trailHistory.length > TRAIL_COUNT) trailHistory.pop();
      for (let i = 0; i < TRAIL_COUNT; i++) {
        const tr = trailMeshes[i];
        const pt = trailHistory[i];
        if (pt) {
          tr.mesh.visible = true;
          tr.mesh.position.set(pt.x, BALL_Y, pt.z);
          tr.mesh.scale.setScalar(tr.baseScale);
          tr.mat.color.copy(ballTint);
        } else {
          tr.mesh.visible = false;
        }
      }
    } else if (state !== "paused") {
      for (const tr of trailMeshes) tr.mesh.visible = false;
    }

    if (state === "won" && winCelebrateTimer > 0) {
      winCelebrateTimer -= dt;
      if (Math.random() < dt * 4.5) {
        const fx = (Math.random() * 2 - 1) * (HALF_W - 1.5);
        const fz = -6 + Math.random() * 8;
        const c = new THREE.Color(PALETTE[ROW_KEYS[Math.floor(Math.random() * ROW_KEYS.length)]]);
        spawnRing(fx, 0.25, fz, c, 3.8, 0.6);
        spawnSparks(fx, 0.9, fz, c, 20, 1.25);
      }
    }

    if (state !== "paused") {
      for (const s of shards) {
        if (!s.active) continue;
        s.life -= dt;
        if (s.life <= 0) { s.active = false; s.mesh.visible = false; continue; }
        s.vy -= 16 * dt;
        s.x += s.vx * dt;
        s.y += s.vy * dt;
        s.z += s.vz * dt;
        if (s.y < 0.12) { s.y = 0.12; s.vy = Math.abs(s.vy) * 0.45; s.vx *= 0.85; s.vz *= 0.85; }
        s.mesh.position.set(s.x, s.y, s.z);
        s.mesh.rotation.x += s.rx * dt;
        s.mesh.rotation.y += s.ry * dt;
        s.mesh.rotation.z += s.rz * dt;
        s.mesh.scale.setScalar(Math.max(0.01, s.life / s.maxLife));
      }

      for (const r of rings) {
        if (!r.active) continue;
        r.life -= dt;
        if (r.life <= 0) { r.active = false; r.mesh.visible = false; continue; }
        const p = 1 - r.life / r.maxLife;
        const ease = 1 - Math.pow(1 - p, 3);
        r.mesh.scale.setScalar(0.35 + ease * r.maxScale);
        r.mat.opacity = (1 - p) * 0.85;
      }

      let sparksDirty = false;
      for (let i = 0; i < SPARK_COUNT; i++) {
        const p = sparkData[i];
        if (!p.active) continue;
        sparksDirty = true;
        p.life -= dt;
        if (p.life <= 0) {
          p.active = false;
          sparkPos[i * 3 + 1] = -50;
          continue;
        }
        p.vy -= 12 * dt;
        p.x += p.vx * dt;
        p.y = Math.max(0.08, p.y + p.vy * dt);
        p.z += p.vz * dt;
        const fade = p.life / p.maxLife;
        sparkPos[i * 3] = p.x;
        sparkPos[i * 3 + 1] = p.y;
        sparkPos[i * 3 + 2] = p.z;
        sparkCol[i * 3] = p.r * fade;
        sparkCol[i * 3 + 1] = p.g * fade;
        sparkCol[i * 3 + 2] = p.b * fade;
      }
      if (sparksDirty) {
        sparkPoints.geometry.attributes.position.needsUpdate = true;
        sparkPoints.geometry.attributes.color.needsUpdate = true;
      }

      for (let i = 0; i < AMBIENT_COUNT; i++) {
        ambientPos[i * 3 + 1] = 0.6 + ((Math.sin(animTime * 0.45 + ambientPhases[i]) * 0.5 + 0.5) * 3.8);
      }
      ambientPoints.geometry.attributes.position.needsUpdate = true;
    }
  }

  // UI & Event Wiring
  function syncMuteLabel() {
    muteBtn.textContent = isMuted() ? "SFX OFF" : "SFX ON";
  }
  syncMuteLabel();
  const offMute = onMuteChange(syncMuteLabel);

  root.querySelector("#modern-back")!.addEventListener("click", onBack, { signal });
  root.querySelector("#modern-title-switch")!.addEventListener("click", onBack, { signal });
  root.querySelector("#modern-pause-switch")!.addEventListener("click", onBack, { signal });
  root.querySelector("#modern-over-switch")!.addEventListener("click", onBack, { signal });
  root.querySelector("#modern-start")!.addEventListener("click", () => startRound(), { signal });
  root.querySelector("#modern-again")!.addEventListener("click", () => startRound(), { signal });
  root.querySelector("#modern-resume")!.addEventListener("click", () => show("playing"), { signal });
  root.querySelector("#modern-help-close")!.addEventListener("click", () => show(helpFrom), { signal });
  muteBtn.addEventListener("click", () => toggleMute(), { signal });
  pauseBtn.addEventListener("click", () => {
    if (state === "playing") show("paused");
    else if (state === "paused") show("playing");
  }, { signal });
  helpBtn.addEventListener("click", () => {
    if (state === "help") show(helpFrom);
    else {
      helpFrom = state === "playing" ? "paused" : state;
      show("help");
    }
  }, { signal });

  window.addEventListener("resize", fitCamera, { signal });
  window.addEventListener("keydown", (event) => {
    const allCodes = Object.values(ACTIONS).flat() as readonly string[];
    if (allCodes.includes(event.code)) event.preventDefault();
    if (!event.repeat) {
      pressed.add(event.code);
      stepPressed.add(event.code);
    }
    held.add(event.code);
    unlockSound();
  }, { signal });
  window.addEventListener("keyup", (event) => held.delete(event.code), { signal });
  window.addEventListener("blur", () => held.clear(), { signal });
  document.addEventListener("visibilitychange", () => {
    if (document.hidden && state === "playing") show("paused");
  }, { signal });

  renderer.domElement.addEventListener("pointermove", (event) => {
    setPointerFromEvent(event);
    if (event.pointerType !== "mouse") inputMode = "mouse";
  }, { signal });
  renderer.domElement.addEventListener("pointerdown", (event) => {
    setPointerFromEvent(event);
    if (event.pointerType !== "mouse") inputMode = "mouse";
    clicks.add(event.button);
    stepClicks.add(event.button);
    unlockSound();
  }, { signal });
  renderer.domElement.addEventListener("contextmenu", (event) => event.preventDefault(), { signal });

  fitCamera();
  reset();

  const clock = new THREE.Clock();
  let accumulator = 0;

  function frame() {
    const dt = Math.min(clock.getDelta(), 0.1);

    if (wasPressed("mute")) toggleMute();
    if (state === "help") {
      if (pressed.size) show(helpFrom);
    } else if (wasPressed("help") && state !== "playing") {
      helpFrom = state;
      show("help");
    } else if (state === "title" || state === "over" || state === "won") {
      if (wasPressed("action") || wasClicked(0)) startRound();
      else if (wasPressed("pause")) onBack();
    } else if (state === "paused") {
      if (wasPressed("pause")) show("playing");
    } else if (wasPressed("pause")) {
      show("paused");
    } else {
      accumulator += dt;
      for (let steps = 0; accumulator >= STEP && steps < 12 && state === "playing"; steps++) {
        inStep = true;
        update(STEP);
        inStep = false;
        stepPressed.clear();
        stepClicks.clear();
        accumulator -= STEP;
      }
    }

    if (state !== "playing") {
      accumulator = 0;
      stepPressed.clear();
      stepClicks.clear();
    }
    pressed.clear();
    clicks.clear();

    draw(dt);
    scoreEl.textContent = String(score);
    shake = Math.max(0, shake - dt);
    const shakeX = (Math.random() - 0.5) * shake;
    const shakeY = (Math.random() - 0.5) * shake;
    camera.position.x += shakeX;
    camera.position.y += shakeY;
    composer.render();
    camera.position.x -= shakeX;
    camera.position.y -= shakeY;
  }

  renderer.setAnimationLoop(frame);

  return {
    destroy() {
      renderer.setAnimationLoop(null);
      for (const id of timeouts) window.clearTimeout(id);
      ac.abort();
      offMute();
      gameplayStop();
      void audio?.close().catch(() => {});
      scene.traverse((obj) => {
        if (obj instanceof THREE.Mesh || obj instanceof THREE.Points) {
          obj.geometry?.dispose();
          const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
          for (const m of mats) {
            if ("map" in m && m.map instanceof THREE.Texture) m.map.dispose();
            m.dispose();
          }
        }
      });
      composer.dispose();
      renderer.dispose();
      root.innerHTML = "";
    },
  };
}
