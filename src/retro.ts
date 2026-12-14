import { createRenderer } from "./art";
import { createGame, stepGame, TICK_MS, WIDTH, type Game } from "./game";
import { gameplayStart, gameplayStop, happytime, isMuted, onMuteChange, toggleMute } from "./platform";

export interface ModeController {
  destroy(): void;
}

const PROMPTS = {
  demo: { title: "PHILOKANOID '98", sub: "1998 DOS Brick-Breaker · 9 Power-Up Capsules", action: "Play" },
  serve: { title: "BALL LOST", sub: "Click, tap, or press Space to launch", action: "Launch Ball" },
  gameover: { title: "GAME OVER", sub: "Insert coin to try again", action: "Play Again" },
};

function playTone(audio: AudioContext | undefined, frequency: NonNullable<Game["tone"]>) {
  if (isMuted() || audio?.state !== "running") return;
  const oscillator = audio.createOscillator();
  const volume = audio.createGain();
  const now = audio.currentTime;
  oscillator.type = "square";
  oscillator.frequency.value = frequency;
  volume.gain.setValueAtTime(0.04, now);
  volume.gain.exponentialRampToValueAtTime(0.001, now + 0.05);
  oscillator.connect(volume).connect(audio.destination);
  oscillator.start(now);
  oscillator.stop(now + 0.05);
}

export function mountRetro(root: HTMLElement, onBack: () => void): ModeController {
  root.innerHTML = `
    <div class="retro-shell">
      <header class="mode-bar">
        <div class="mode-bar-left">
          <button class="bar-btn" id="retro-back" type="button">← Modes</button>
          <span class="mode-tag retro-tag">RETRO '98</span>
        </div>
        <div class="mode-bar-right">
          <button class="bar-btn" id="retro-pause" type="button">Pause</button>
          <button class="bar-btn" id="retro-mute" type="button">SFX ON</button>
        </div>
      </header>

      <main class="arcade">
        <section class="cabinet" aria-label="Philokanoid '98 game">
          <dl class="scoreboard">
            <div><dt>Score</dt><dd id="retro-score">000000</dd></div>
            <div><dt>Level</dt><dd id="retro-level">01</dd></div>
            <div><dt>Lives</dt><dd id="retro-lives">05</dd></div>
            <div><dt>Power</dt><dd id="retro-power" class="power-val">—</dd></div>
          </dl>

          <div class="screen">
            <canvas id="retro-canvas" width="320" height="200" tabindex="0" aria-label="Philokanoid '98 playfield"></canvas>
            <div class="prompt" id="retro-prompt">
              <div class="prompt-card">
                <p id="retro-prompt-title" aria-live="polite">Loading game…</p>
                <p id="retro-prompt-sub" class="prompt-sub"></p>
                <div class="prompt-actions">
                  <button id="retro-play" class="retro-cta" type="button" hidden>Play</button>
                  <button id="retro-switch" class="retro-secondary" type="button" hidden>Switch Mode</button>
                </div>
              </div>
            </div>
          </div>

          <ul class="controls">
            <li><b>Move</b> Mouse, Touch, or <kbd>←</kbd> <kbd>→</kbd> / <kbd>A</kbd> <kbd>D</kbd></li>
            <li><b>Launch / Fire</b> Click, Tap, or <kbd>Space</kbd></li>
            <li><b>Pause</b> <kbd>P</kbd> / <kbd>Esc</kbd></li>
            <li><b>Demo</b> <kbd>X</kbd></li>
          </ul>
        </section>
      </main>
    </div>
  `;

  const canvas = root.querySelector<HTMLCanvasElement>("#retro-canvas")!;
  const playBtn = root.querySelector<HTMLButtonElement>("#retro-play")!;
  const switchBtn = root.querySelector<HTMLButtonElement>("#retro-switch")!;
  const backBtn = root.querySelector<HTMLButtonElement>("#retro-back")!;
  const pauseBtn = root.querySelector<HTMLButtonElement>("#retro-pause")!;
  const muteBtn = root.querySelector<HTMLButtonElement>("#retro-mute")!;
  const promptEl = root.querySelector<HTMLDivElement>("#retro-prompt")!;
  const titleEl = root.querySelector<HTMLParagraphElement>("#retro-prompt-title")!;
  const subEl = root.querySelector<HTMLParagraphElement>("#retro-prompt-sub")!;
  const scoreEl = root.querySelector("#retro-score")!;
  const levelEl = root.querySelector("#retro-level")!;
  const livesEl = root.querySelector("#retro-lives")!;
  const powerEl = root.querySelector("#retro-power")!;

  let destroyed = false;
  let rafId = 0;
  let paused = false;
  let game = createGame();
  let queuedAction = false;
  let queuedQuit = false;
  let queuedDirection = 0;
  let pointerDown = false;
  let pointerX: number | undefined;
  let audio: AudioContext | undefined;
  const keys = new Set<string>();
  const ac = new AbortController();
  const { signal } = ac;

  function syncMuteLabel() {
    muteBtn.textContent = isMuted() ? "SFX OFF" : "SFX ON";
  }
  syncMuteLabel();
  const offMute = onMuteChange(syncMuteLabel);

  function unlockAudio() {
    if (typeof AudioContext === "undefined") return;
    audio ??= new AudioContext();
    if (audio.state !== "running") void audio.resume().catch(() => {});
  }

  function triggerAction() {
    if (paused) {
      setPaused(false);
      return;
    }
    queuedAction = true;
    unlockAudio();
  }

  function setPaused(next: boolean) {
    if (next && game.phase !== "playing") return;
    paused = next;
    pauseBtn.textContent = paused ? "Resume" : "Pause";
    if (paused) {
      gameplayStop();
      promptEl.hidden = false;
      titleEl.textContent = "PAUSED";
      subEl.textContent = "Press Esc or P to resume";
      playBtn.textContent = "Resume";
      playBtn.hidden = false;
      switchBtn.hidden = false;
    } else {
      updateDisplay(game, undefined, true);
      if (game.phase === "playing") gameplayStart();
    }
  }

  function updateDisplay(curr: Game, previous?: Game, force = false) {
    if (force || previous?.score !== curr.score) {
      scoreEl.textContent = String(curr.score).padStart(6, "0");
    }
    if (force || previous?.level !== curr.level) {
      levelEl.textContent = String(curr.level).padStart(2, "0");
      if (previous && curr.level > previous.level) happytime();
    }
    if (force || previous?.lives !== curr.lives) {
      livesEl.textContent = String(curr.lives).padStart(2, "0");
    }
    const effectName = curr.effect ? curr.effect.power : "—";
    if (force || previous?.effect?.power !== curr.effect?.power) {
      powerEl.textContent = effectName;
    }
    if (paused) return;
    if (!force && previous?.phase === curr.phase) return;

    if (curr.phase === "playing") {
      gameplayStart();
      promptEl.hidden = true;
    } else {
      gameplayStop();
      promptEl.hidden = false;
      titleEl.textContent = PROMPTS[curr.phase].title;
      subEl.textContent = curr.phase === "gameover"
        ? `Final score: ${String(curr.score).padStart(6, "0")} · Level ${curr.level}`
        : PROMPTS[curr.phase].sub;
      playBtn.textContent = PROMPTS[curr.phase].action;
      playBtn.hidden = false;
      switchBtn.hidden = false;
    }
  }

  function movePointer(event: PointerEvent) {
    const bounds = canvas.getBoundingClientRect();
    if (bounds.width <= 0) return;
    const rawX = ((event.clientX - bounds.left) * WIDTH) / bounds.width;
    pointerX = Math.round(rawX - game.paddleWidth / 2);
  }

  backBtn.addEventListener("click", onBack, { signal });
  switchBtn.addEventListener("click", onBack, { signal });
  muteBtn.addEventListener("click", () => {
    toggleMute();
    canvas.focus({ preventScroll: true });
  }, { signal });
  pauseBtn.addEventListener("click", () => {
    setPaused(!paused);
    canvas.focus({ preventScroll: true });
  }, { signal });

  playBtn.addEventListener("click", () => {
    canvas.focus({ preventScroll: true });
    triggerAction();
  }, { signal });

  canvas.addEventListener("pointermove", (event) => {
    if (event.pointerType === "mouse" || pointerDown) movePointer(event);
  }, { signal });

  canvas.addEventListener("pointerdown", (event) => {
    if (event.pointerType === "mouse" && event.button !== 0) return;
    canvas.focus({ preventScroll: true });
    movePointer(event);
    pointerDown = true;
    triggerAction();
  }, { signal });

  window.addEventListener("pointerup", () => { pointerDown = false; }, { signal });
  window.addEventListener("pointercancel", () => { pointerDown = false; }, { signal });

  window.addEventListener("keydown", (event) => {
    const handled = [
      "ArrowLeft", "ArrowRight", "KeyA", "KeyD",
      "Space", "Enter", "KeyX", "KeyP", "Escape", "KeyM",
    ];
    if (!handled.includes(event.code)) return;
    event.preventDefault();
    keys.add(event.code);
    if (event.repeat) return;

    if (event.code === "KeyM") {
      toggleMute();
      return;
    }
    if (event.code === "Escape" || event.code === "KeyP") {
      if (game.phase === "playing") setPaused(!paused);
      else if (event.code === "Escape") onBack();
      return;
    }
    if (event.code === "ArrowLeft" || event.code === "KeyA") queuedDirection = -1;
    if (event.code === "ArrowRight" || event.code === "KeyD") queuedDirection = 1;
    if (event.code === "Space" || event.code === "Enter") triggerAction();
    if (event.code === "KeyX") {
      paused = false;
      queuedQuit = true;
    }
  }, { signal });

  window.addEventListener("keyup", (event) => keys.delete(event.code), { signal });
  window.addEventListener("blur", () => {
    keys.clear();
    pointerDown = false;
    queuedDirection = 0;
  }, { signal });

  let previousTime = performance.now();
  let elapsed = 0;
  document.addEventListener("visibilitychange", () => {
    previousTime = performance.now();
    elapsed = 0;
    if (document.hidden && game.phase === "playing" && !paused) setPaused(true);
  }, { signal });

  void createRenderer(canvas)
    .then((render) => {
      if (destroyed) return;
      render(game);
      updateDisplay(game, undefined, true);
      canvas.focus({ preventScroll: true });

      const frame = (time: number) => {
        if (destroyed) return;
        elapsed += Math.max(0, Math.min(time - previousTime, 4 * TICK_MS));
        previousTime = time;

        if (!paused) {
          const previous = game;
          while (elapsed >= TICK_MS) {
            const left = keys.has("ArrowLeft") || keys.has("KeyA");
            const right = keys.has("ArrowRight") || keys.has("KeyD");
            const direction = left || right ? Number(right) - Number(left) : queuedDirection;
            game = stepGame(game, {
              paddleX: direction ? game.paddleX + direction * 6 : pointerX,
              action: queuedAction,
              fire: pointerDown || keys.has("Space"),
              quit: queuedQuit,
            }, [Math.random(), Math.random()]);
            pointerX = undefined;
            queuedAction = false;
            queuedQuit = false;
            queuedDirection = 0;
            if (game.tone && game.phase !== "demo") playTone(audio, game.tone);
            elapsed -= TICK_MS;
          }
          if (previous !== game) {
            render(game);
            updateDisplay(game, previous);
          }
        } else {
          elapsed = 0;
        }
        rafId = requestAnimationFrame(frame);
      };

      previousTime = performance.now();
      rafId = requestAnimationFrame(frame);
    })
    .catch(() => {
      if (destroyed) return;
      titleEl.textContent = "Could not load Retro '98 artwork.";
      subEl.textContent = "Reload or try Modern 3D mode.";
      switchBtn.hidden = false;
    });

  return {
    destroy() {
      destroyed = true;
      cancelAnimationFrame(rafId);
      ac.abort();
      offMute();
      gameplayStop();
      void audio?.close().catch(() => {});
      root.innerHTML = "";
    },
  };
}
