import { HEIGHT, PADDLE_WIDTH, PADDLE_Y, WIDTH, brickX, brickY } from "./logic.js";

const ASSETS = {
  background: "cdn/value.8c45bbbc831ea2c7f2d54bafffd6d19ec399a8cb97f7c8cfef07f342559d48af.png",
  ball: "cdn/value.a5257758739c2bccf279ae600deb774a16b96f3f9a20a15cc4b91c915b532f1c.png",
  block: "cdn/value.0d0649926f3ffa6a8cdf4157daf6f5789e79de2fedacef94ffe8c06ce4cde5b5.png",
  capsule: "cdn/value.a8c7a57b1fbd3d17e4c8118117f9761f2479f015cbefb126c813c8f0c4764598.png",
  paddle: "cdn/value.151e03d70867b1f28334bc28937aadfc4e1d49a15154bb2bcb81c7acdb9afed6.png",
};

// Original 1998 DOS 17-color palette shifted on each level advance.
const PALETTE17 = [
  [0, 0, 0], [128, 128, 128], [128, 0, 0], [128, 128, 0],
  [0, 128, 0], [0, 128, 128], [0, 0, 128], [128, 0, 128],
  [128, 128, 64], [0, 64, 64], [0, 128, 255], [0, 64, 128],
  [64, 0, 255], [128, 64, 0], [255, 255, 255], [192, 192, 192],
  [255, 0, 0],
];

const PALETTE_LOOKUP = new Map(
  PALETTE17.map(([r, g, b], idx) => [(r << 16) | (g << 8) | b, idx]),
);

async function loadSpriteSource(path) {
  const bytes = await files.bytes(path);
  const blob = new Blob([bytes], { type: "image/png" });
  const bitmap = await createImageBitmap(blob);
  const c = new OffscreenCanvas(bitmap.width, bitmap.height);
  const ctx = c.getContext("2d");
  ctx.drawImage(bitmap, 0, 0);
  const data = ctx.getImageData(0, 0, bitmap.width, bitmap.height).data;
  bitmap.close?.();
  return { width: c.width, height: c.height, data };
}

function paintLevelSprite(src, level, transparent = true) {
  const c = new OffscreenCanvas(src.width, src.height);
  const ctx = c.getContext("2d");
  const out = ctx.createImageData(src.width, src.height);
  const d = src.data;
  const o = out.data;
  for (let i = 0; i < d.length; i += 4) {
    const key = (d[i] << 16) | (d[i + 1] << 8) | d[i + 2];
    const idx = PALETTE_LOOKUP.get(key);
    if (transparent && idx === 0) continue;
    if (idx !== undefined) {
      const shifted = PALETTE17[(idx + level - 1) % 17];
      o[i] = shifted[0];
      o[i + 1] = shifted[1];
      o[i + 2] = shifted[2];
      o[i + 3] = 255;
    } else {
      o[i] = d[i];
      o[i + 1] = d[i + 1];
      o[i + 2] = d[i + 2];
      o[i + 3] = 255;
    }
  }
  ctx.putImageData(out, 0, 0);
  return c;
}

export async function createRenderer(screenCanvas) {
  const ctx = screenCanvas.getContext("2d");
  ctx.imageSmoothingEnabled = false;
  const [background, ball, block, capsule, paddle] = await Promise.all([
    loadSpriteSource(ASSETS.background),
    loadSpriteSource(ASSETS.ball),
    loadSpriteSource(ASSETS.block),
    loadSpriteSource(ASSETS.capsule),
    loadSpriteSource(ASSETS.paddle),
  ]);

  function buildArtwork(level) {
    return {
      level,
      background: paintLevelSprite(background, level, false),
      ball: paintLevelSprite(ball, level, true),
      block: paintLevelSprite(block, level, true),
      capsule: paintLevelSprite(capsule, level, true),
      paddle: paintLevelSprite(paddle, level, true),
    };
  }

  let sprites = buildArtwork(1);
  ctx.font = "bold 8px monospace";
  ctx.textAlign = "center";

  return (game) => {
    if (sprites.level !== game.level) sprites = buildArtwork(game.level);
    ctx.drawImage(sprites.background, 0, 0);
    for (let index = 0; index < game.bricks.length; index += 1) {
      if (game.bricks[index]) {
        ctx.drawImage(sprites.block, brickX(index), brickY(index, game.level));
      }
    }

    const x = Math.round(game.paddleX);
    if (game.laserY !== null) {
      ctx.fillStyle = "#ffe75d";
      ctx.fillRect(x + game.paddleWidth / 2, game.laserY, 1, PADDLE_Y - game.laserY);
    }
    for (let offset = 0; offset < game.paddleWidth; offset += PADDLE_WIDTH) {
      ctx.drawImage(sprites.paddle, x + offset, PADDLE_Y);
    }
    if (game.capsule) {
      ctx.drawImage(sprites.capsule, Math.round(game.capsule.x), game.capsule.y);
    }
    ctx.drawImage(sprites.ball, Math.round(game.ball.x), Math.round(game.ball.y));

    if (game.notice) {
      const y = HEIGHT - game.notice.ticks + 8;
      const text = game.notice.power.toUpperCase();
      ctx.strokeStyle = "#17101b";
      ctx.lineWidth = 2;
      ctx.fillStyle = "#fff1b5";
      ctx.strokeText(text, WIDTH / 2, y);
      ctx.fillText(text, WIDTH / 2, y);
    }
  };
}
