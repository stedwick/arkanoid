# Philokanoid

Two brick-breaker editions in one browser game by Philip Brocoum:

- **Modern** — Sculpted 3D neon tabletop built with Three.js, bloom lighting, tumbling brick shards, and pentatonic combo chimes.
- **Retro '98** — Faithful web rebuild of the original 1998 DOS game with authentic pixel bitmaps, 17-color level palette shifts, 9 power-up capsules, lasers, and square-wave synth sound.

[![Philokanoid edition chooser](screenshot.png)](https://stedwick.github.io/arkanoid/)

## Play in a browser

- **[GitHub Pages](https://stedwick.github.io/arkanoid/)**
- **[Spawn](https://www.spawn.co/@stedwick)** (Core 2 native 3D + Retro '98 on the `spawn` branch)
- **[itch.io](https://stedwick.itch.io/)**
- **[CrazyGames](https://developer.crazygames.com/games)**

Choose **Modern** or **Retro '98** at launch, or switch editions anytime from the top bar. Move with mouse, touch, arrow keys, or `A` / `D`. Launch or fire with click, tap, or `Space`.

## Local development

```bash
npm install
npm run dev
```

- `npm test` — Run unit tests for game rules
- `npm run build` — Type-check and build static web bundle in `dist/`
- `npm run build:crazygames` — Build with CrazyGames SDK v3 in `dist-crazygames/`
- `npm run package` — Run tests, build both targets, and package verified zips in `release/`

See [docs/PUBLISHING.md](docs/PUBLISHING.md) for platform upload checklists (GitHub Pages, itch.io, CrazyGames, and Spawn).

## Original DOS version

See [the original DOS release](C_legacy/README.md) for the 1998 C source, DOS assets, and Boxer instructions.
