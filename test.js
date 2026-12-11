const assert = require("node:assert/strict");
const {
  STAGES,
  MATERIALS,
  fastExpNeg,
  nextStageIndex,
  parseAutoEvolveSeconds,
  computeWhipSurge,
  computeFrameDt,
  damp,
  stepSpring,
  computeIrisParallax,
  createBlinkState,
  pickBlinkCount,
  evalBlinkClosure,
  stepBlinkState,
  shouldTriggerJutsu,
  jutsuTypeForMode,
  createJutsuState,
  triggerJutsu,
  stepJutsuState,
  evalJutsuFrame,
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

assert.equal(STAGES.length, 11);
assert.equal(Object.keys(MATERIALS).length, 5);
assert.ok(MATERIALS[2].length >= 30);
assert.ok(MATERIALS[3].length >= 16);
assert.ok(MATERIALS[4].length >= 40);
assert.equal(nextStageIndex(0), 1);
assert.equal(nextStageIndex(10), 0);
assert.equal(nextStageIndex(0, 11, -1), 10);
assert.equal(nextStageIndex(3, 11, -1), 2);
assert.equal(parseAutoEvolveSeconds(""), 0);
assert.equal(parseAutoEvolveSeconds("?auto=1"), 0);
assert.equal(parseAutoEvolveSeconds("?auto=20"), 20);
assert.equal(computeWhipSurge(0, 20, 0), 0);
assert.ok(computeWhipSurge(0, 220, 0) > 0.5);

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
  if (stage.mode === "itachi" || stage.mode === "obito" || stage.mode === "sasuke") {
    // All MS/EMS designs have a crimson red center circle and dark outer ring
    assert.equal(sampleSharinganMask(0, 0, 0, 0, 0.36, stage, 0), 0);
    assert.ok(sampleSharinganMask(0.22, 0, 0.22, 0, 0.36, stage, 0) > 0.9);
    assert.ok(sampleSharinganMask(0.89, 0, 0.89, 0, 0.36, stage, 0) > 0.9);
  } else if (stage.mode === "izuna") {
    assert.equal(sampleSharinganMask(0, 0, 0, 0, 0.36, stage, 0), 0);
    assert.ok(sampleSharinganMask(0.35, 0, 0.35, 0, 0.36, stage, 0) > 0.9);
    assert.ok(sampleSharinganMask(0.94, 0, 0.94, 0, 0.36, stage, 0) > 0.9);
  } else if (
    stage.mode === "shisui" ||
    stage.mode === "madara" ||
    stage.mode === "indra"
  ) {
    // Black center pupil & dark outer ring
    assert.equal(sampleSharinganMask(0, 0, 0, 0, 0.36, stage, 0), 1);
    assert.ok(sampleSharinganMask(0.95, 0, 0.95, 0, 0.36, stage, 0) > 0.9);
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

// Sasuke EMS: crimson 12 o'clock tip (0, -0.78), black 6 o'clock wedge (0, 0.42), black outer notch (0.75, 0)
const sasuke = STAGES.find((s) => s.mode === "sasuke");
assert.ok(sasuke);
assert.ok(sampleSharinganMask(0, -0.78, 0.78, -Math.PI / 2, 0.36, sasuke, 0) < 0.1);
assert.ok(sampleSharinganMask(0, 0.42, 0.42, Math.PI / 2, 0.36, sasuke, 0) > 0.9);
assert.ok(sampleSharinganMask(0.75, 0, 0.75, 0, 0.36, sasuke, 0) > 0.9);

// Shisui MS: black center dot, crimson ring at r=0.14, black shuriken arm at (0.1, -0.7), crimson outer bay at (0.55, -0.55)
const shisui = STAGES.find((s) => s.mode === "shisui");
assert.ok(shisui);
assert.equal(sampleSharinganMask(0.14, 0, 0.14, 0, 0.36, shisui, 0), 0);
assert.ok(sampleSharinganMask(0.1, -0.7, Math.hypot(0.1, -0.7), Math.atan2(-0.7, 0.1), 0.36, shisui, 0) > 0.8);
assert.ok(sampleSharinganMask(0.55, -0.55, Math.hypot(0.55, -0.55), Math.atan2(-0.55, 0.55), 0.36, shisui, 0) < 0.1);

// Madara MS: crimson 12 o'clock dot at (0, -0.49), black surrounding ring at (0, -0.30), outer crimson arc at (0, -0.82)
const madara = STAGES.find((s) => s.mode === "madara");
assert.ok(madara);
assert.ok(sampleSharinganMask(0, -0.49, 0.49, -Math.PI / 2, 0.36, madara, 0) < 0.1);
assert.ok(sampleSharinganMask(0, -0.3, 0.3, -Math.PI / 2, 0.36, madara, 0) > 0.9);

// Indra MS: single black spiral coil winding outward from center bulb across red iris
const indra = STAGES.find((s) => s.mode === "indra");
assert.ok(indra);
assert.equal(sampleSharinganMask(0, -0.19, 0.19, -Math.PI / 2, 0.36, indra, 0), 0);
assert.ok(sampleSharinganMask(0, -0.365, 0.365, -Math.PI / 2, 0.36, indra, 0) > 0.9);
assert.ok(sampleSharinganMask(0, -0.52, 0.52, -Math.PI / 2, 0.36, indra, 0) < 0.1);
assert.ok(sampleSharinganMask(0, -0.66, 0.66, -Math.PI / 2, 0.36, indra, 0) > 0.9);

// Izuna MS: crimson center dot (0,0), solid black hub (0.35,0), 12 o'clock bar (0,-0.78), 6 o'clock crimson arc (0,0.78)
const izuna = STAGES.find((s) => s.mode === "izuna");
assert.ok(izuna);
assert.ok(sampleSharinganMask(0, -0.78, 0.78, -Math.PI / 2, 0.36, izuna, 0) > 0.9);
assert.ok(sampleSharinganMask(0, 0.78, 0.78, Math.PI / 2, 0.36, izuna, 0) < 0.1);
assert.ok(sampleSharinganMask(0.7, -0.35, Math.hypot(0.7, -0.35), Math.atan2(-0.35, 0.7), 0.36, izuna, 0) < 0.1);

const veins = buildVeins(64);
assert.equal(veins.data.length, 64 * 64);
assert.ok(veins.data.some((v) => v > 0.2));

const iris = buildIris(32, 64);
assert.equal(iris.fib.length, 32 * 64);
assert.ok(iris.coll.some((v) => v > 0.8));

// Multi-route non-straight blood paths diverge cleanly across routes 0..3
const tears = createTearStates();
assert.equal(tears.length, 4);
assert.ok(tears[0].lxn < -0.6); // primary weeping stream begins near inner tear duct
const drop = tears[1];
assert.equal(drop.phase, "pool");
for (let i = 0; i < 120; i += 1) stepTear(drop, 0.05, 0);
assert.ok(drop.phase === "slide" || drop.phase === "fall");
for (let i = 0; i < 300; i += 1) stepTear(drop, 0.05, 0);
assert.ok(drop.dropVel >= 0 && drop.dropVel < 800);
const routesX = [0, 1, 2, 3].map((r) => tearPathX(100, 120, 8, 0.02, 0.4, 0, r));
assert.equal(new Set(routesX.map((x) => Math.round(x))).size, 4);
assert.ok(routesX.every((x) => Math.abs(x - 100) > 8));

// Multi-blink: blinks twice ~1 out of 5 times (rand01 >= 0.8) with quick inter-blink pauses
assert.equal(pickBlinkCount(0.2), 1);
assert.equal(pickBlinkCount(0.79), 1);
assert.equal(pickBlinkCount(0.8), 2);
assert.equal(pickBlinkCount(0.9), 2);
assert.equal(evalBlinkClosure(-1), 0);
assert.equal(evalBlinkClosure(0.085), 1);
assert.equal(evalBlinkClosure(0.24), 0);

const bState = createBlinkState();
let tSec = 2.2;
let startedBlinks = 0;
let wasActive = false;
for (let i = 0; i < 90; i += 1) {
  stepBlinkState(bState, tSec, 0.016, 0.9);
  const active = bState.elapsed >= 0;
  if (active && !wasActive) startedBlinks += 1;
  wasActive = active;
  tSec += 0.016;
}
assert.equal(startedBlinks, 2);
assert.equal(bState.remaining, 0);
assert.ok(bState.nextAt > tSec + 2.5);

// 144Hz compatibility: computeFrameDt handles sub-7ms frames, negative skew, and tab-switch clamps
const dt144 = computeFrameDt(1000 / 144, 0);
assert.ok(Math.abs(dt144 - 1 / 144) < 1e-6);
assert.equal(computeFrameDt(10, 12), 0);
assert.equal(computeFrameDt(200, 0), 0.033);
assert.ok(Math.abs(damp(0, 10, 28, dt144) - 10 * (1 - Math.exp(-28 / 144))) < 1e-6);

// Deeper 3D iris parallax: center has zero shift; oblique gaze separates fiber depth past front pattern
const pCenter = computeIrisParallax(0.2, -0.1, 0, 0, 1 / 0.44);
assert.equal(pCenter.ix, pCenter.fix);
assert.equal(pCenter.iy, pCenter.fiy);
const pTurned = computeIrisParallax(0.2, -0.1, 0.4, -0.2, 1 / 0.44);
assert.ok(Math.abs(pTurned.fix - 0.2) > Math.abs(pTurned.ix - 0.2));
assert.ok(Math.abs(pTurned.fiy + 0.1) > Math.abs(pTurned.iy + 0.1));

// Rare 1-in-10 custom anime jutsu animations: Amaterasu, Kamui, Susanoo
assert.equal(shouldTriggerJutsu(0.89), false);
assert.equal(shouldTriggerJutsu(0.9), true);
assert.equal(jutsuTypeForMode("itachi"), "amaterasu");
assert.equal(jutsuTypeForMode("obito"), "kamui");
assert.equal(jutsuTypeForMode("sasuke"), "susanoo");
assert.equal(jutsuTypeForMode("tomoe"), null);

const jState = createJutsuState();
assert.equal(triggerJutsu(jState, "itachi", false, 0.89), false);
assert.equal(triggerJutsu(jState, "itachi", false, 0.92), true);
stepJutsuState(jState, 0.3);
assert.equal(evalJutsuFrame(jState).closure, 1); // closes eye first like anime
stepJutsuState(jState, 0.72);
const amaOpen = evalJutsuFrame(jState);
assert.equal(amaOpen.closure, 0);
assert.ok(amaOpen.amaterasuFlare > 0.7 && amaOpen.spinBoost > 5);

assert.equal(triggerJutsu(jState, "obito", true), true);
stepJutsuState(jState, 0.3);
assert.equal(evalJutsuFrame(jState).closure, 1); // closes eye first
stepJutsuState(jState, 0.95);
const kamuiOpen = evalJutsuFrame(jState);
assert.equal(kamuiOpen.closure, 0);
assert.ok(kamuiOpen.kamuiWarp > 0.7 && kamuiOpen.spinBoost > 10);

assert.equal(triggerJutsu(jState, "sasuke", true), true);
stepJutsuState(jState, 1.1);
const susanooFrame = evalJutsuFrame(jState);
assert.ok(susanooFrame.sideBleed > 0.7 && susanooFrame.sideFade > 0.9);
stepJutsuState(jState, 2.0);
assert.equal(jState.type, null); // auto-resets cleanly

console.log("All Crimson Eye 3D ASCII checks passed.");
