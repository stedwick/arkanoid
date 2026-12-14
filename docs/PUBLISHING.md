# Publishing Guide — Philokanoid

Run `npm run package` to run tests, build both web targets, and generate verified upload zips in `release/`:

- `release/philokanoid-itch.zip` — Self-contained HTML5 build (no external scripts)
- `release/philokanoid-crazygames.zip` — HTML5 build with CrazyGames SDK v3 (`gameplayStart`, `gameplayStop`, `happytime`, `muteAudio`)

---

## Store Copy (Itch / CrazyGames / Spawn)

- **Title:** Philokanoid
- **Tagline:** Two brick-breaker editions in one: Modern 3D neon tabletop and Retro '98 DOS arcade.
- **Description:**
  Play Philokanoid two ways right from the title screen:
  - **Modern:** A sculpted 3D neon tabletop arena with bloom lighting, tumbling brick shards, shockwave rings, and rising pentatonic combo chimes.
  - **Retro '98:** A faithful rebuild of a 1998 DOS brick-breaker with original pixel bitmaps, 17-color palette shifts per level, 9 power-up capsules (Sticky Paddle, Lasers, Ball Control, Long Paddle, Fastball, Extra Lives, More Score, Teleport, Warp), and square-wave synth audio.
- **Controls:** Mouse, Touch, or Arrow Keys / `A` `D` to move · Click, Tap, or `Space` to launch/fire · `P` / `Esc` to pause · `M` to mute.
- **Tags:** arcade, brick-breaker, retro, 3d, neon, casual, dos, webgl

---

## 1. GitHub & GitHub Pages

1. Push `main`:
   ```bash
   git push origin main
   ```
2. `.github/workflows/deploy.yml` runs `npm ci`, `npm test`, `npm run build`, and deploys `dist/` to `https://stedwick.github.io/arkanoid/`.

---

## 2. itch.io (`https://stedwick.itch.io/`)

1. Create or edit the **Philokanoid** project on itch.io.
2. Set **Kind of project** to **HTML**.
3. Upload `release/philokanoid-itch.zip` and check **This file will be played in a browser**.
4. **Embed options:**
   - Viewport dimensions: `1280` × `720`
   - Check **Mobile friendly** and **Fullscreen button**
   - Frame options: **Manually set size** (or **Auto-detect** with `1280x720` fallback)
5. Upload cover image (recommended `630×500`) and gameplay screenshots (`screenshot.png` + Modern & Retro shots from `release/screenshots/`).

---

## 3. CrazyGames (`https://developer.crazygames.com/games`)

1. Upload `release/philokanoid-crazygames.zip` in the CrazyGames Developer Portal.
2. Verify in the **CrazyGames QA Tool**:
   - SDK v3 initializes cleanly (`window.CrazyGames.SDK.init()`).
   - `gameplayStart()` fires on play/resume in both Modern and Retro '98.
   - `gameplayStop()` fires on pause, mode switch, ball serve, and game over.
   - `happytime()` fires on level clear / All Clear win.
   - Platform `muteAudio` setting overrides in-game SFX immediately.
   - Zero scrollbars at 16:9 desktop and mobile touch viewports; total bundle size is under 1 MB (well under the 20 MB mobile homepage limit).
3. Prepare CrazyGames cover thumbnails (16:9 landscape `1920×1080`, 1:1 square `800×800`, 2:3 portrait `800×1200`).

---

## 4. Spawn (`https://www.spawn.co/@stedwick`)

1. The `spawn/` folder lives on the `spawn` branch and supports both **Modern 3D** (built natively in Spawn Core 2 3D) and **Retro '98** (original 1998 DOS sprites on an `OffscreenCanvas` shader pass).
2. Push the `spawn` branch to GitHub:
   ```bash
   git push origin spawn
   ```
3. To publish to Spawn, copy or push the `spawn/` folder to your Spawn game repository (`git push` to Spawn's `main` deploys live to the build room).
