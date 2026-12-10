const assert = require("node:assert/strict");
const {
  STAGES,
  MATERIALS,
  fastExpNeg,
  nextStageIndex,
  damp,
  stepSpring,
  sampleBilinear,
  createTearStates,
  stepTear,
  tearPathX,
  sm,
  smf,
  bump,
  computeGazeAngles,
  computeCorneaLights,
  lidAtX,
  sampleSharinganMask,
  buildVeins,
  buildIris,
} = require("./script.js");

assert.equal(STAGES.length, 6);
assert.equal(Object.keys(MATERIALS).length, 5);
assert.ok(MATERIALS[4].length >= 20);
assert.equal(nextStageIndex(0), 1);
assert.equal(nextStageIndex(5), 0);

// Fast exponential LUT approximates Math.exp(-u) accurately
assert.equal(fastExpNeg(0), 1);
assert.ok(Math.abs(fastExpNeg(1) - Math.exp(-1)) < 0.02);
assert.equal(fastExpNeg(10), 0);

assert.equal(sm(-1), 0);
assert.equal(sm(0.5), 0.5);
assert.equal(sm(2), 1);
assert.equal(smf(0, 10, 5), 0.5);
assert.equal(bump(1, 1, 0.5), 1);

assert.equal(damp(0, 10, 8, 0), 0);
const d1 = damp(0, 10, 8, 0.016);
const d2 = damp(d1, 10, 8, 0.016);
assert.ok(d1 > 0 && d2 > d1 && d2 < 10);

// 2nd-order spring physics accelerates toward target & ignores dt <= 0
const sp = { pos: 0, vel: 0 };
assert.equal(stepSpring(sp, 10, 120, 14, 0).pos, 0);
for (let i = 0; i < 60; i += 1) stepSpring(sp, 10, 120, 14, 0.016);
assert.ok(Math.abs(sp.pos - 10) < 0.25);

const centerGaze = computeGazeAngles(0, 0);
assert.equal(centerGaze.yaw, 0);
assert.equal(centerGaze.pitch, 0);
const rightGaze = computeGazeAngles(0.5, -0.3);
assert.ok(rightGaze.yaw > 0 && rightGaze.pitch < 0);

// Corneal white highlights follow eye rotation and foreshorten at oblique angles
const restLights = computeCorneaLights(480, 376, 367, 0, 0);
const turnedLights = computeCorneaLights(480, 376, 367, 0.35, -0.2);
assert.ok(turnedLights.hl1X > restLights.hl1X);
assert.ok(turnedLights.hl1Y < restLights.hl1Y);
assert.ok(turnedLights.scaleX < 1 && turnedLights.scaleY < 1);

const lidCenter = lidAtX(440, 440, 342, 334, 403, 1, 0);
const lidEdge = lidAtX(440 + 403, 440, 342, 334, 403, 1, 0);
assert.ok(lidCenter.loY - lidCenter.upY > lidEdge.loY - lidEdge.upY);

// Bilinear texture interpolation blends smoothly and wraps horizontally
const grid2x2 = new Float32Array([0, 1, 0, 1]);
assert.equal(sampleBilinear(grid2x2, 2, 2, 0.5, 0.5, false), 0.5);
assert.equal(sampleBilinear(grid2x2, 2, 2, 1.5, 0.5, true), 0.5);

for (const stage of STAGES) {
  if (stage.mode === "itachi" || stage.mode === "obito") {
    // Both MS designs have a crimson red center circle and black hub/outer ring
    assert.equal(sampleSharinganMask(0, 0, 0, 0, 0.36, stage, 0), 0);
    assert.ok(sampleSharinganMask(0.22, 0, 0.22, 0, 0.36, stage, 0) > 0.9);
    assert.ok(sampleSharinganMask(0.89, 0, 0.89, 0, 0.36, stage, 0) > 0.9);
  } else {
    assert.ok(sampleSharinganMask(0, 0, 0, 0, 0.36, stage, 0) > 0.9);
  }
}

// Stage sequence: Adaptive Eye (human/line) -> 1/2/3-Tomoe -> Itachi MS -> Obito MS
assert.equal(STAGES[0].mode, "human");
assert.equal(STAGES[1].tomoeCount, 1);
assert.equal(STAGES[2].tomoeCount, 2);
assert.equal(STAGES[3].tomoeCount, 3);

// Hover outside eye (0) = round pupil; hover inside eye (1) = vertical line slit
const adaptive = STAGES[0];
assert.equal(sampleSharinganMask(0, 0.55, 0.55, Math.PI / 2, 0.36, adaptive, 0, 0), 0);
assert.ok(sampleSharinganMask(0, 0.55, 0.55, Math.PI / 2, 0.36, adaptive, 0, 1) > 0.9);
assert.equal(sampleSharinganMask(0.55, 0, 0.55, 0, 0.36, adaptive, 0, 1), 0);

// Tomoe stage has a solid circle line at r=0.58, trails left at rest, and leads clockwise (right) when spinAngle increases
const tomoe3 = STAGES[3];
assert.ok(sampleSharinganMask(0, 0.58, 0.58, Math.PI / 2, 0.36, tomoe3, 0, 0) > 0.9);
assert.ok(sampleSharinganMask(-0.14, -0.52, Math.hypot(-0.14, -0.52), Math.atan2(-0.52, -0.14), 0.36, tomoe3, 0, 0) > 0.8);
assert.ok(sampleSharinganMask(0.14, -0.52, Math.hypot(0.14, -0.52), Math.atan2(-0.52, 0.14), 0.36, tomoe3, 0, 0) < 0.1);
// At spinAngle = +0.5, head has moved clockwise (right) to (+0.58*sin(0.5), -0.58*cos(0.5))
const hx = 0.58 * Math.sin(0.5);
const hy = -0.58 * Math.cos(0.5);
assert.ok(sampleSharinganMask(hx, hy, 0.58, Math.atan2(hy, hx), 0.36, tomoe3, 0.5, 0) > 0.9);

// Itachi MS: C-curved blade bows to -x around s=0.35 and leaves crimson bays between blades
const itachi = STAGES.find((s) => s.mode === "itachi");
assert.ok(itachi);
assert.ok(sampleSharinganMask(-0.1, -0.35, Math.hypot(-0.1, -0.35), Math.atan2(-0.35, -0.1), 0.36, itachi, 0) > 0.8);
assert.equal(sampleSharinganMask(0.45, -0.25, Math.hypot(0.45, -0.25), Math.atan2(-0.25, 0.45), 0.36, itachi, 0), 0);

// Obito MS: inner ring at 0.63, clockwise hooked fin at rel=0.4/r=0.68, and crimson gap at r=0.45/rel=-1.0
const obito = STAGES.find((s) => s.mode === "obito");
assert.ok(obito);
assert.ok(sampleSharinganMask(0, 0, 0.63, Math.PI, 0.36, obito, 0) > 0.9);
assert.ok(sampleSharinganMask(0, 0, 0.68, 0.4, 0.36, obito, 0) > 0.8);
assert.ok(sampleSharinganMask(0, 0, 0.45, -1.0, 0.36, obito, 0) < 0.05);

const veins = buildVeins(64);
assert.equal(veins.data.length, 64 * 64);
assert.ok(veins.data.some((v) => v > 0.2));

const iris = buildIris(32, 64);
assert.equal(iris.fib.length, 32 * 64);
assert.ok(iris.coll.some((v) => v > 0.8));

// Blood drop physics: pool -> slide -> fall -> respawn cleanly
const tears = createTearStates();
assert.equal(tears.length, 4);
const drop = tears[1];
assert.equal(drop.phase, "pool");
for (let i = 0; i < 120; i += 1) stepTear(drop, 0.05, 0);
assert.ok(drop.phase === "slide" || drop.phase === "fall");
for (let i = 0; i < 300; i += 1) stepTear(drop, 0.05, 0);
assert.ok(tearPathX(100, 80, 8, 0.02, 0.4, 5) !== 100);

console.log("All Crimson Eye 3D ASCII checks passed.");
