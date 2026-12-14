import "./style.css";
import { initPlatform, isMuted, onMuteChange, toggleMute } from "./platform";
import { mountRetro, type ModeController } from "./retro";

type GameMode = "modern" | "retro";

const app = document.querySelector<HTMLDivElement>("#app")!;
let activeController: ModeController | null = null;
let launcherAbort: AbortController | null = null;
let offLauncherMute: (() => void) | null = null;
let launchEpoch = 0;

function teardown() {
  launchEpoch += 1;
  activeController?.destroy();
  activeController = null;
  launcherAbort?.abort();
  launcherAbort = null;
  offLauncherMute?.();
  offLauncherMute = null;
}

function launchMode(mode: GameMode) {
  teardown();
  if (mode === "modern") {
    const epoch = launchEpoch;
    app.innerHTML = `<div class="modern-shell"><div class="modern-screen show"><div class="modern-card"><p>Loading Modern 3D…</p></div></div></div>`;
    void import("./modern").then(({ mountModern }) => {
      if (epoch !== launchEpoch) return;
      activeController = mountModern(app, () => showLauncher("modern"));
    }).catch(() => {
      if (epoch !== launchEpoch) return;
      showLauncher("retro");
    });
  } else {
    activeController = mountRetro(app, () => showLauncher("retro"));
  }
}

function showLauncher(initialFocus: GameMode = "modern") {
  teardown();
  app.innerHTML = `
    <main class="launcher">
      <div class="launcher-top">
        <span class="credit">PHILIP BROCOUM · TWO EDITIONS</span>
        <button id="launcher-mute" class="bar-btn" type="button">SFX ON</button>
      </div>

      <header class="hero">
        <h1>PHILOKANOID</h1>
        <p>Choose your brick-breaker edition</p>
      </header>

      <section class="mode-grid" aria-label="Choose game mode">
        <button class="mode-card mode-modern" id="pick-modern" type="button" data-mode="modern">
          <div class="card-art card-art-modern" aria-hidden="true">
            <svg viewBox="0 0 280 140" fill="none" xmlns="http://www.w3.org/2000/svg">
              <defs>
                <linearGradient id="mbg" x1="0" y1="0" x2="0" y2="140" gradientUnits="userSpaceOnUse">
                  <stop stop-color="#1b2140"/>
                  <stop offset="1" stop-color="#111424"/>
                </linearGradient>
                <filter id="mglow" x="-40%" y="-40%" width="180%" height="180%">
                  <feGaussianBlur stdDeviation="4" result="b"/>
                  <feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge>
                </filter>
              </defs>
              <rect width="280" height="140" rx="10" fill="url(#mbg)"/>
              <path d="M28 18 H252 L268 128 H12 Z" fill="#181c31" stroke="#7aa2f7" stroke-opacity="0.45" stroke-width="1.5"/>
              <g filter="url(#mglow)">
                <rect x="44" y="28" width="34" height="10" rx="3" fill="#f7768e"/>
                <rect x="84" y="28" width="34" height="10" rx="3" fill="#f7768e"/>
                <rect x="124" y="28" width="34" height="10" rx="3" fill="#f7768e"/>
                <rect x="164" y="28" width="34" height="10" rx="3" fill="#f7768e"/>
                <rect x="204" y="28" width="34" height="10" rx="3" fill="#f7768e"/>

                <rect x="41" y="43" width="35" height="10" rx="3" fill="#ff9e64"/>
                <rect x="82" y="43" width="35" height="10" rx="3" fill="#ff9e64"/>
                <rect x="123" y="43" width="35" height="10" rx="3" fill="#ff9e64"/>
                <rect x="164" y="43" width="35" height="10" rx="3" fill="#ff9e64"/>
                <rect x="205" y="43" width="35" height="10" rx="3" fill="#ff9e64"/>

                <rect x="38" y="58" width="36" height="10" rx="3" fill="#9ece6a"/>
                <rect x="80" y="58" width="36" height="10" rx="3" fill="#9ece6a"/>
                <rect x="166" y="58" width="36" height="10" rx="3" fill="#9ece6a"/>
                <rect x="208" y="58" width="36" height="10" rx="3" fill="#9ece6a"/>

                <circle cx="152" cy="86" r="6" fill="#ffffff"/>
                <circle cx="144" cy="95" r="4" fill="#7aa2f7" fill-opacity="0.55"/>
                <circle cx="137" cy="103" r="2.5" fill="#7aa2f7" fill-opacity="0.3"/>

                <rect x="102" y="112" width="76" height="10" rx="5" fill="#d7def7"/>
                <rect x="118" y="114" width="44" height="6" rx="3" fill="#7aa2f7"/>
                <rect x="98" y="113" width="8" height="8" rx="4" fill="#ff9e64"/>
                <rect x="174" y="113" width="8" height="8" rx="4" fill="#ff9e64"/>
              </g>
            </svg>
          </div>
          <div class="card-body">
            <div class="card-head">
              <span class="badge modern-badge">3D · WEBGL</span>
              <span class="shortcut"><kbd>1</kbd></span>
            </div>
            <h2>Modern</h2>
            <p>Sculpted 3D neon tabletop with bloom lighting, tumbling brick shards, and combo chimes.</p>
            <span class="card-cta modern-btn">Play Modern →</span>
          </div>
        </button>

        <button class="mode-card mode-retro" id="pick-retro" type="button" data-mode="retro">
          <div class="card-art card-art-retro" aria-hidden="true">
            <svg viewBox="0 0 280 140" fill="none" xmlns="http://www.w3.org/2000/svg" shape-rendering="crispEdges">
              <rect width="280" height="140" rx="10" fill="#180e18"/>
              <rect x="12" y="12" width="256" height="116" fill="#100810" stroke="#75524f" stroke-width="2"/>
              <rect x="24" y="24" width="22" height="9" fill="#d46636"/>
              <rect x="50" y="24" width="22" height="9" fill="#d46636"/>
              <rect x="76" y="24" width="22" height="9" fill="#d46636"/>
              <rect x="102" y="24" width="22" height="9" fill="#d46636"/>
              <rect x="128" y="24" width="22" height="9" fill="#d46636"/>
              <rect x="154" y="24" width="22" height="9" fill="#d46636"/>
              <rect x="180" y="24" width="22" height="9" fill="#d46636"/>
              <rect x="206" y="24" width="22" height="9" fill="#d46636"/>
              <rect x="232" y="24" width="22" height="9" fill="#d46636"/>

              <rect x="24" y="37" width="22" height="9" fill="#ffe29a"/>
              <rect x="50" y="37" width="22" height="9" fill="#ffe29a"/>
              <rect x="76" y="37" width="22" height="9" fill="#ffe29a"/>
              <rect x="128" y="37" width="22" height="9" fill="#ffe29a"/>
              <rect x="154" y="37" width="22" height="9" fill="#ffe29a"/>
              <rect x="206" y="37" width="22" height="9" fill="#ffe29a"/>
              <rect x="232" y="37" width="22" height="9" fill="#ffe29a"/>

              <rect x="24" y="50" width="22" height="9" fill="#67b8a8"/>
              <rect x="50" y="50" width="22" height="9" fill="#67b8a8"/>
              <rect x="154" y="50" width="22" height="9" fill="#67b8a8"/>
              <rect x="180" y="50" width="22" height="9" fill="#67b8a8"/>
              <rect x="206" y="50" width="22" height="9" fill="#67b8a8"/>

              <rect x="186" y="72" width="14" height="7" fill="#ff7eb6"/>
              <rect x="140" y="58" width="2" height="58" fill="#ffe75d"/>
              <rect x="96" y="84" width="7" height="7" fill="#fff1be"/>
              <rect x="112" y="114" width="58" height="8" fill="#ffe29a"/>
              <rect x="112" y="114" width="8" height="8" fill="#d46636"/>
              <rect x="162" y="114" width="8" height="8" fill="#d46636"/>
            </svg>
          </div>
          <div class="card-body">
            <div class="card-head">
              <span class="badge retro-badge">1998 · DOS PIXEL ART</span>
              <span class="shortcut"><kbd>2</kbd></span>
            </div>
            <h2>Retro '98</h2>
            <p>Original 1998 DOS bitmaps, shifting 17-color palettes, 9 power-up capsules, lasers &amp; square-wave synth.</p>
            <span class="card-cta retro-btn">Play Retro '98 →</span>
          </div>
        </button>
      </section>

      <footer class="launcher-foot">
        Press <kbd>1</kbd> for Modern, <kbd>2</kbd> for Retro '98, or click a card · Switch editions anytime in-game
      </footer>
    </main>
  `;

  launcherAbort = new AbortController();
  const { signal } = launcherAbort;

  const modernBtn = app.querySelector<HTMLButtonElement>("#pick-modern")!;
  const retroBtn = app.querySelector<HTMLButtonElement>("#pick-retro")!;
  const muteBtn = app.querySelector<HTMLButtonElement>("#launcher-mute")!;

  const syncMute = () => {
    muteBtn.textContent = isMuted() ? "SFX OFF" : "SFX ON";
  };
  syncMute();
  offLauncherMute = onMuteChange(syncMute);

  muteBtn.addEventListener("click", () => toggleMute(), { signal });
  modernBtn.addEventListener("click", () => launchMode("modern"), { signal });
  retroBtn.addEventListener("click", () => launchMode("retro"), { signal });

  let selected: GameMode = initialFocus;
  const focusSelected = () => {
    (selected === "modern" ? modernBtn : retroBtn).focus({ preventScroll: true });
  };
  focusSelected();

  window.addEventListener("keydown", (event) => {
    if (event.code === "Digit1" || event.code === "Numpad1") {
      event.preventDefault();
      launchMode("modern");
    } else if (event.code === "Digit2" || event.code === "Numpad2") {
      event.preventDefault();
      launchMode("retro");
    } else if (event.code === "ArrowLeft" || event.code === "KeyA") {
      event.preventDefault();
      selected = "modern";
      focusSelected();
    } else if (event.code === "ArrowRight" || event.code === "KeyD") {
      event.preventDefault();
      selected = "retro";
      focusSelected();
    } else if (event.code === "KeyM") {
      event.preventDefault();
      toggleMute();
    }
  }, { signal });
}

void initPlatform().finally(() => {
  const param = new URLSearchParams(window.location.search).get("mode");
  if (param === "modern" || param === "retro") {
    launchMode(param);
  } else {
    showLauncher("modern");
  }
});
