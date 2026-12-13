import { createRenderer } from "./art.js";
import { HEIGHT, TICK_MS, WIDTH, createGame, stepGame } from "./logic.js";

room.solo = true;

const screenCanvas = new OffscreenCanvas(WIDTH, HEIGHT);
{
  const initCtx = screenCanvas.getContext("2d");
  initCtx.fillStyle = "#0e0b16";
  initCtx.fillRect(0, 0, WIDTH, HEIGHT);
}

const viewRect = new Float32Array([0.05, 0.12, 0.95, 0.90]);

export const textures = {
  screen: { source: screenCanvas },
};

export const buffers = {
  viewRect,
};

export const passes = [
  { label: "screen", shader: "drawScreen", target: "display" },
];

export const shader = `
var<uniform> viewRect: vec4f;

fn drawScreen(p: Pixel) -> vec4f {
  let uv = p.uv;
  let u0 = viewRect.x;
  let v0 = viewRect.y;
  let u1 = viewRect.z;
  let v1 = viewRect.w;

  let padX = 0.004;
  let padY = 0.006;

  if (uv.x >= u0 && uv.x <= u1 && uv.y >= v0 && uv.y <= v1) {
    let localUv = vec2f((uv.x - u0) / (u1 - u0), (uv.y - v0) / (v1 - v0));
    let c = textureSampleLevel(screen, nearestSampler, localUv, 0.0).rgb;
    return vec4f(c, 1.0);
  }

  // Subtle retro cabinet bezel frame
  if (uv.x >= u0 - padX && uv.x <= u1 + padX && uv.y >= v0 - padY && uv.y <= v1 + padY) {
    return vec4f(0.14, 0.08, 0.28, 1.0);
  }

  // Dark arcade surround gradient (linear RGB)
  let grad = mix(vec3f(0.014, 0.009, 0.028), vec3f(0.006, 0.004, 0.014), uv.y);
  return vec4f(grad, 1.0);
}
`;

// Minimal camera & local input thing
spawn({ camera: 0, at: [1, 0, 0, 0], size: [1, 1, 1] });
const ctrlThing = spawn({ controls: {} });

let game = createGame("demo");
let render = null;
let loadError = null;
let elapsed = 0;
let lastPointerX = -1;
let prevPointerDown = false;
let soundOn = true;
let audio = null;
let lastW = 0;
let lastH = 0;

const PROMPTS = {
  demo: { title: "PHILOKANOID '98", sub: "1998 DOS Brick-Breaker", action: "Play" },
  serve: { title: "BALL LOST", sub: "Ready for next serve", action: "Launch ball" },
  gameover: { title: "GAME OVER", sub: "Final Score", action: "Play again" },
};

// HUD Boxes
const hudScore = spawn({
  text: "SCORE 000000",
  style: `font:700 15px monospace; color:#fff2b8; letter-spacing:1px;`,
});
const hudLevel = spawn({
  text: "LVL 01",
  style: `font:700 15px monospace; color:#a9e6ff; letter-spacing:1px;`,
});
const hudLives = spawn({
  text: "LIVES 05",
  style: `font:700 15px monospace; color:#ff9eb5; letter-spacing:1px;`,
});
const hudPower = spawn({
  text: "",
  style: `font:700 13px monospace; color:#ffe75d; background:rgba(255,231,93,.14); border:1px solid rgba(255,231,93,.45); border-radius:6px; padding:3px 8px; display:none;`,
});
const soundBtn = spawn({
  press: {},
  text: "SFX ON",
  style: `font:700 12px monospace; color:#e6dcff; background:rgba(120,88,200,.28); border:1px solid rgba(180,150,255,.5); border-radius:6px; padding:5px 10px; cursor:pointer; &:hover { background:rgba(145,112,230,.45); }`,
});

spawn({
  style: `position:absolute; top:calc(env(safe-area-inset-top) + 10px); left:16px; right:16px; display:flex; align-items:center; justify-content:space-between; gap:12px; padding:8px 16px; background:rgba(16,12,28,.86); border:1px solid rgba(130,96,210,.4); border-radius:10px; pointer-events:none;`,
  children: [
    spawn({
      text: "PHILOKANOID '98",
      style: `font:800 16px monospace; color:#ffcf54; letter-spacing:1.5px;`,
    }),
    spawn({
      style: `display:flex; align-items:center; gap:18px;`,
      children: [hudScore, hudLevel, hudLives, hudPower],
    }),
    spawn({
      style: `pointer-events:auto;`,
      children: [soundBtn],
    }),
  ],
});

const promptTitle = spawn({
  text: "PHILOKANOID '98",
  style: `font:800 26px monospace; color:#ffe75d; letter-spacing:2px; text-align:center;`,
});
const promptSub = spawn({
  text: "1998 DOS Brick-Breaker",
  style: `font:500 14px monospace; color:#d8cef0; text-align:center;`,
});
const playBtn = spawn({
  press: {},
  text: "Play",
  style: `font:800 16px monospace; color:#181024; background:#ffe75d; border:2px solid #fff6c2; border-radius:8px; padding:10px 28px; cursor:pointer; letter-spacing:1px; &:hover { background:#fff39c; } &:active { transform:scale(.97); }`,
});
const overlayCard = spawn({
  style: `position:absolute; left:50%; top:52%; transform:translate(-50%,-50%); display:flex; flex-direction:column; align-items:center; gap:12px; padding:22px 32px; background:rgba(15,11,26,.90); border:2px solid rgba(255,231,93,.65); border-radius:14px; box-shadow:0 12px 36px rgba(0,0,0,.6);`,
  children: [promptTitle, promptSub, playBtn],
});

spawn({
  text: "Mouse / Touch / Arrows to move  •  Click or Space to launch & fire  •  X for Demo",
  style: `position:absolute; bottom:calc(env(safe-area-inset-bottom) + 8px); left:16px; right:16px; text-align:center; font:500 12px monospace; color:rgba(216,206,240,.72); pointer-events:none;`,
});

function unlockAudio() {
  if (!soundOn || typeof AudioContext === "undefined") return;
  audio ??= new AudioContext();
  if (audio.state !== "running") void audio.resume().catch(() => {});
}

function playTone(freq) {
  if (!soundOn || audio?.state !== "running") return;
  const osc = audio.createOscillator();
  const gain = audio.createGain();
  const now = audio.currentTime;
  osc.type = "square";
  osc.frequency.value = freq;
  gain.gain.setValueAtTime(0.04, now);
  gain.gain.exponentialRampToValueAtTime(0.001, now + 0.05);
  osc.connect(gain).connect(audio.destination);
  osc.start(now);
  osc.stop(now + 0.05);
}

function updateLayout() {
  const cw = canvas.width || 1280;
  const ch = canvas.height || 720;
  if (cw === lastW && ch === lastH) return;
  lastW = cw;
  lastH = ch;

  const topPad = 68;
  const bottomPad = 36;
  const sidePad = 20;
  const availW = Math.max(160, cw - sidePad * 2);
  const availH = Math.max(100, ch - topPad - bottomPad);
  const aspect = WIDTH / HEIGHT; // 1.6

  let drawW = availW;
  let drawH = drawW / aspect;
  if (drawH > availH) {
    drawH = availH;
    drawW = drawH * aspect;
  }
  const x0 = (cw - drawW) / 2;
  const y0 = topPad + (availH - drawH) / 2;

  viewRect[0] = x0 / cw;
  viewRect[1] = y0 / ch;
  viewRect[2] = (x0 + drawW) / cw;
  viewRect[3] = (y0 + drawH) / ch;
  gpu.writeBuffer(viewRect);
}

let prevScore = -1;
let prevLevel = -1;
let prevLives = -1;
let prevPhase = "";
let prevEffect = "";

function syncHud() {
  if (prevScore !== game.score) {
    prevScore = game.score;
    hudScore.text = `SCORE ${String(game.score).padStart(6, "0")}`;
  }
  if (prevLevel !== game.level) {
    prevLevel = game.level;
    hudLevel.text = `LVL ${String(game.level).padStart(2, "0")}`;
  }
  if (prevLives !== game.lives) {
    prevLives = game.lives;
    hudLives.text = `LIVES ${String(game.lives).padStart(2, "0")}`;
  }
  const effName = game.effect ? game.effect.power.toUpperCase() : "";
  if (prevEffect !== effName) {
    prevEffect = effName;
    hudPower.text = effName;
    hudPower.style = effName
      ? `font:700 13px monospace; color:#ffe75d; background:rgba(255,231,93,.14); border:1px solid rgba(255,231,93,.45); border-radius:6px; padding:3px 8px;`
      : `display:none;`;
  }
  if (prevPhase !== game.phase) {
    prevPhase = game.phase;
    if (game.phase === "playing") {
      overlayCard.style = `display:none;`;
    } else {
      const p = PROMPTS[game.phase];
      promptTitle.text = loadError ? "LOAD ERROR" : p.title;
      promptSub.text = loadError || (game.phase === "gameover" ? `Final Score: ${String(game.score).padStart(6, "0")}` : p.sub);
      playBtn.text = p.action;
      overlayCard.style = `position:absolute; left:50%; top:52%; transform:translate(-50%,-50%); display:flex; flex-direction:column; align-items:center; gap:12px; padding:22px 32px; background:rgba(15,11,26,.90); border:2px solid rgba(255,231,93,.65); border-radius:14px; box-shadow:0 12px 36px rgba(0,0,0,.6);`;
    }
  }
}

createRenderer(screenCanvas)
  .then((fn) => {
    render = fn;
    render(game);
  })
  .catch((err) => {
    loadError = String(err?.message || err);
    prevPhase = "";
    syncHud();
  });

export function step(dt) {
  updateLayout();

  if (soundBtn.press.pressed) {
    soundOn = !soundOn;
    soundBtn.text = soundOn ? "SFX ON" : "SFX OFF";
    if (soundOn) unlockAudio();
  }

  const c = ctrlThing.controls;
  const playClicked = playBtn.press.pressed;
  const pointerJustPressed = pointer.down && !prevPointerDown;
  prevPointerDown = pointer.down;

  let queuedAction = playClicked || c.action.pressed || (game.phase === "playing" && pointerJustPressed);
  if (queuedAction) unlockAudio();

  const cw = canvas.width || 1280;
  const rectX0 = viewRect[0] * cw;
  const rectW = Math.max(1, (viewRect[2] - viewRect[0]) * cw);

  let pointerPaddleX;
  const pointerMoved = pointer.x !== lastPointerX;
  if (pointerMoved || pointer.down) {
    lastPointerX = pointer.x;
    const mapped = Math.round(((pointer.x - rectX0) * WIDTH) / rectW) - Math.round(game.paddleWidth / 2);
    if (pointer.x >= rectX0 - 40 && pointer.x <= rectX0 + rectW + 40) {
      pointerPaddleX = mapped;
    }
  }

  elapsed += Math.min(dt * 1000, 4 * TICK_MS);
  let didStep = false;
  while (elapsed >= TICK_MS) {
    const dir = (c.right.held ? 1 : 0) - (c.left.held ? 1 : 0);
    const next = stepGame(
      game,
      {
        paddleX: dir !== 0 ? game.paddleX + dir * 6 : pointerPaddleX,
        action: queuedAction,
        fire: c.action.held || pointer.down,
        quit: c.quit.pressed,
      },
      [Math.random(), Math.random()],
    );
    queuedAction = false;
    pointerPaddleX = undefined;
    game = next;
    didStep = true;
    if (game.tone && game.phase !== "demo") playTone(game.tone);
    elapsed -= TICK_MS;
  }

  if (didStep && render) render(game);
  syncHud();
}
