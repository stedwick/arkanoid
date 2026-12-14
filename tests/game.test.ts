import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { createGame, stepGame, type Game, type Power } from "../src/game.ts";

function playing(): Game {
  return stepGame(createGame(), { action: true });
}

function catchCapsule(power: Power, game = playing()): Game {
  return stepGame({ ...game, capsule: { x: game.paddleX, y: 190, power } }, {});
}

describe("a run", () => {
  test("starts from the demo, waits after a miss, and ends at zero lives", () => {
    assert.equal(createGame().phase, "demo");
    const game = playing();
    assert.deepEqual([game.phase, game.score, game.level, game.lives], ["playing", 0, 1, 5]);

    const missed = { ...game, ball: { x: 60, y: 185, vx: 3, vy: 5 } };
    const serve = stepGame(missed, {});
    assert.deepEqual([serve.phase, serve.lives], ["serve", 4]);
    assert.deepEqual(stepGame(serve, { paddleX: 240 }).ball, serve.ball);
    assert.equal(stepGame(serve, { action: true }).phase, "playing");

    const over = stepGame({ ...missed, lives: 1 }, {});
    assert.deepEqual([over.phase, over.lives], ["gameover", 0]);
    assert.equal(stepGame(over, { action: true }).lives, 5);
    assert.equal(stepGame(game, { quit: true }).phase, "demo");
  });

  test("advances with five bricks left and carries the score and lives forward", () => {
    const game = playing();
    const bricks = game.bricks.map((_, index) => index >= 144);
    const advanced = stepGame({ ...game, bricks, ball: { x: 248, y: 46, vx: 0, vy: -5 } }, {});

    assert.deepEqual([advanced.level, advanced.score, advanced.lives], [2, 4007, 8]);
    assert.equal(advanced.bricks.filter(Boolean).length, 150);
    assert.equal(bricks.filter(Boolean).length, 6);
  });
});

describe("ball collisions", () => {
  test("a fast ball hits the first row it crosses and scores once", () => {
    const game = playing();
    const hit = stepGame({ ...game, ball: { x: 20, y: 55, vx: 0, vy: -35 } }, {});

    assert.equal(hit.score, 7);
    assert.equal(hit.bricks[121], false);
    assert.equal(hit.bricks[91], true);
    assert.ok(hit.ball.vy > 0);
    assert.equal(game.bricks[121], true);
  });

  test("the paddle turns the ball away and changes its angle at the edge", () => {
    const game = playing();
    const hit = stepGame({ ...game, ball: { x: 140, y: 186, vx: 0, vy: 5 } }, {});

    assert.equal(hit.ball.vx, -1);
    assert.equal(hit.ball.vy, -5);
    assert.equal(hit.lives, 5);
  });

  test("hitting the side of a brick reverses horizontal travel", () => {
    const game = playing();
    const bricks = game.bricks.map((exists, index) => (index === 0 ? false : exists));
    const hit = stepGame({ ...game, bricks, ball: { x: 16, y: 20, vx: 4, vy: 0 } }, {});
    assert.deepEqual([hit.score, hit.bricks[1], hit.bricks[2], hit.ball.vx, hit.ball.vy], [7, false, true, -4, 0]);
  });
});

describe("capsules", () => {
  test("the first drop is Teleport, and a missed capsule leaves the field", () => {
    const game = playing();
    const dropped = stepGame({ ...game, ball: { x: 20, y: 46, vx: 0, vy: -5 } }, {}, [0.05, 0]);
    assert.equal(dropped.capsule?.power, "Teleport");
    assert.equal(stepGame({ ...dropped, capsule: { x: 20, y: 199, power: "Teleport" } }, {}).capsule, null);
  });

  test("later drops use the random power-up roll", () => {
    const game = { ...playing(), firstCapsule: false, ball: { x: 20, y: 46, vx: 0, vy: -5 } };
    assert.equal(stepGame(game, {}, [0.05, 0.25]).capsule?.power, "Lasers");
    assert.equal(stepGame(game, {}, [0.05, 0.99]).capsule?.power, "Teleport");
  });

  test("awards the catch score and applies the five immediate effects", () => {
    assert.equal(catchCapsule("Fastball").ball.vx, 9);
    assert.equal(catchCapsule("Extra Lives").lives, 8);
    assert.equal(catchCapsule("More Score").score, 1020);
    assert.equal(catchCapsule("Teleport").ball.y, 10);
    const warped = catchCapsule("Warp");
    assert.deepEqual([warped.level, warped.score, warped.lives], [2, 4020, 8]);
  });

  test("Sticky Paddle holds, follows, releases, and also releases on expiry", () => {
    const sticky = catchCapsule("Sticky Paddle");
    const caught = stepGame({ ...sticky, ball: { x: 145, y: 185, vx: 0, vy: 5 } }, {});
    assert.equal(caught.stuck, true);
    assert.equal(stepGame(caught, { paddleX: 200 }).ball.x, 207.5);
    assert.equal(stepGame(caught, { action: true }).ball.vy, -6);
    const expired = stepGame({ ...caught, effect: { power: "Sticky Paddle", ticks: 1 } }, {});
    assert.equal(expired.stuck, false);
    assert.ok(expired.ball.vy < 0);
  });

  test("Long Paddle doubles the width and expires", () => {
    const long = catchCapsule("Long Paddle");
    assert.equal(long.paddleWidth, 40);
    const expired = stepGame({ ...long, effect: { power: "Long Paddle", ticks: 1 } }, { paddleX: 320 });
    assert.deepEqual([expired.paddleWidth, expired.paddleX], [20, 300]);
  });

  test("immediate powers refresh a long paddle, and a second extension adds width", () => {
    const long = catchCapsule("Long Paddle");
    const scored = catchCapsule("More Score", { ...long, effect: { power: "Long Paddle", ticks: 31 } });
    assert.deepEqual([scored.score, scored.paddleWidth, scored.effect?.ticks], [1040, 40, 900]);
    const wider = catchCapsule("Long Paddle", scored);
    assert.equal(wider.paddleWidth, 60);
    assert.equal(catchCapsule("Lasers", wider).paddleWidth, 20);
  });

  test("Lasers score one brick per tick from the lowest row in their path", () => {
    const laser = catchCapsule("Lasers");
    const shot = stepGame(laser, { paddleX: 130, fire: true });
    assert.deepEqual([shot.score, shot.bricks[133], shot.bricks[103], shot.laserY], [27, false, true, 40]);
    assert.equal(stepGame(shot, {}).laserY, null);
  });

  test("Ball Control follows the paddle and passes through a brick", () => {
    const control = catchCapsule("Ball Control");
    const hit = stepGame({ ...control, ball: { x: 50, y: 46, vx: 3, vy: -5 } }, { paddleX: 14 });
    assert.equal(hit.ball.x, 21.5);
    assert.equal(hit.ball.vy, -5);
    assert.equal(hit.score, 27);
  });
});
