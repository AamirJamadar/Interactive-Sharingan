const WIDTH = 880;
const CELL_W = 4;
const CELL_H = 8;
const COLS = Math.floor(WIDTH / CELL_W); // 220
const ROWS = 90;
const TOP = ROWS * CELL_H; // 720
const SCALE = TOP / 1140; // ~0.6316

const EX = WIDTH * 0.5;
const EY = 342;
const EYE_ZOOM = 1.12;
const ER = 472 * SCALE * EYE_ZOOM;
const HW = 550 * SCALE * 1.16;

const SATURATION = 1.22;
const BRIGHTNESS = 1.2;
const BLOOM = 0.52;
const BLOOM_WIDE = 0.22;

const MATERIALS = {
  1: " .'`^,:;-~=+*xX#%@", // orbital skin & folds
  2: " .'`^,:;~-_+<>r!/\\vcznoes*xO0DQ8#%@", // wet bone-white sclera
  3: " .,:;~-=+*rxvoO8#%@", // bloodshot veins & liquid blood
  4: " .'`^,:;-~_=+<>i!|/\\()rxvcuznseatmwkO0QGB8MW&%#@", // concave iris & retina
  5: " .:-=+xX#%@", // lashes, lid rim, stitches
};

const STAGES = [
  { name: "Crimson Adaptive Eye", mode: "human", tomoeCount: 0 },
  { name: "1-Tomoe Sharingan", mode: "tomoe", tomoeCount: 1 },
  { name: "2-Tomoe Sharingan", mode: "tomoe", tomoeCount: 2 },
  { name: "3-Tomoe Sharingan", mode: "tomoe", tomoeCount: 3 },
  { name: "Itachi Mangekyō Sharingan", mode: "itachi", tomoeCount: 0 },
  { name: "Obito Mangekyō Sharingan", mode: "obito", tomoeCount: 0 },
  { name: "Sasuke Eternal Mangekyō Sharingan", mode: "sasuke", tomoeCount: 0 },
  { name: "Shisui Mangekyō Sharingan", mode: "shisui", tomoeCount: 0 },
  { name: "Madara Mangekyō Sharingan", mode: "madara", tomoeCount: 0 },
  { name: "Indra Mangekyō Sharingan", mode: "indra", tomoeCount: 0 },
  { name: "Izuna Mangekyō Sharingan", mode: "izuna", tomoeCount: 0 },
];

const TEARS = [
  [-0.68, 0.2, 32.0, 8.2, 0.022, 0.35, 1.08, 225, 0],
  [0.26, 0.85, 35.0, -9.0, 0.021, 1.55, 1.15, 240, 1],
  [-0.22, 1.65, 31.0, 8.6, 0.024, 2.55, 1.02, 210, 2],
  [0.62, 2.45, 29.0, -7.2, 0.023, 0.95, 0.95, 195, 3],
];

// Fast LUTs to eliminate per-cell Math.pow and Math.exp calls inside render()
const POW_LUT_SIZE = 256;
const SAT_LUT = new Float32Array(POW_LUT_SIZE);
const LEVEL_POW_LUT = new Float32Array(POW_LUT_SIZE);
const POW_155_LUT = new Float32Array(POW_LUT_SIZE);
const POW_085_LUT = new Float32Array(POW_LUT_SIZE);
const POW_030_LUT = new Float32Array(POW_LUT_SIZE);
for (let i = 0; i < POW_LUT_SIZE; i += 1) {
  const u = i / (POW_LUT_SIZE - 1);
  SAT_LUT[i] = Math.pow(u, SATURATION);
  LEVEL_POW_LUT[i] = Math.pow(u, 0.85);
  POW_155_LUT[i] = Math.pow(u, 1.55);
  POW_085_LUT[i] = Math.pow(u, 0.85);
  POW_030_LUT[i] = Math.pow(u, 0.3);
}

const EXP_LUT_SIZE = 512;
const EXP_MAX = 8.0;
const EXP_SCALE = (EXP_LUT_SIZE - 1) / EXP_MAX;
const EXP_NEG_LUT = new Float32Array(EXP_LUT_SIZE);
for (let i = 0; i < EXP_LUT_SIZE; i += 1) {
  EXP_NEG_LUT[i] = Math.exp(-(i / EXP_SCALE));
}

function fastExpNeg(u) {
  if (u <= 0) return 1;
  if (u >= EXP_MAX) return 0;
  return EXP_NEG_LUT[(u * EXP_SCALE) | 0];
}

function createTearStates() {
  return TEARS.map(([lxn, delay, speed, camp, cfreq, ph, sc, maxLen, route], i) => ({
    lxn,
    delay,
    speed,
    camp,
    cfreq,
    ph,
    sc,
    maxLen,
    route: route ?? (i % 4),
    phase: i === 0 || i === 2 ? "slide" : "pool",
    pool: i === 0 || i === 2 ? 1 : clamp(1 - delay * 0.28, 0.12, 0.92),
    len: i === 0 ? 78 : i === 2 ? 26 : 0,
    dropY: i === 0 ? 78 : i === 2 ? 26 : 0,
    dropVel: 0,
    trailFade: 1,
    age: 0,
  }));
}

function stepTear(tear, dtSec, jolt = 0) {
  if (dtSec <= 0) return tear;
  tear.age += dtSec;

  if (tear.phase === "pool") {
    const swellPulse = 0.85 + 0.3 * Math.sin(tear.age * 3.1 + tear.ph);
    tear.pool += dtSec * (0.46 * swellPulse + jolt * 0.48);
    if (tear.pool >= 1) {
      tear.pool = 1;
      tear.phase = "slide";
      tear.len = 3;
      tear.dropY = 3;
      tear.dropVel = tear.speed * 0.55;
      tear.trailFade = 1;
    }
    return tear;
  }

  if (tear.phase === "slide") {
    // Surface tension stick-slip pulses along skin pores before heavy release
    const tension = Math.pow(0.5 + 0.5 * Math.sin(tear.age * 2.6 + tear.ph), 2.1);
    const creep = 0.42 + 0.86 * tension;
    const weightGain = 0.58 + 0.72 * (tear.len / tear.maxLen);
    const accel = (tear.speed * creep + jolt * 46) * weightGain;
    tear.dropVel = damp(tear.dropVel, accel, 5.5, dtSec);
    tear.len += tear.dropVel * dtSec;
    tear.dropY = tear.len;

    if (tear.len >= tear.maxLen) {
      tear.phase = "fall";
      tear.dropVel = Math.max(tear.dropVel * 1.18, 42);
    }
    return tear;
  }

  // Gravity acceleration with quadratic viscous/air drag after pinch-off
  const drag = Math.min(0.85, (tear.dropVel * 0.0012)) * tear.dropVel;
  tear.dropVel += (540 - drag) * dtSec;
  tear.dropY += tear.dropVel * dtSec;
  tear.trailFade = Math.max(0, tear.trailFade - dtSec * 0.42);

  if (tear.dropY > 540 && tear.trailFade <= 0.01) {
    tear.phase = "pool";
    tear.pool = 0;
    tear.len = 0;
    tear.dropY = 0;
    tear.dropVel = 0;
    tear.trailFade = 1;
    // Rotate flow route on respawn so the same eye pocket weaves down fresh contours
    tear.route = ((tear.route || 0) + 1) % 4;
    tear.ph = (tear.ph + 1.15) % (Math.PI * 2);
  }
  return tear;
}

function tearPathX(x0, dy, camp, cfreq, ph, sway, route = 0) {
  const d = Math.max(dy, 0);
  const w1 = Math.sin(d * cfreq + ph);
  const w2 = Math.sin(d * cfreq * 2.35 + ph * 1.9);
  const w3 = Math.sin(d * cfreq * 4.9 + ph * 0.7);
  let bend = 0;
  if (route === 0) {
    const u = Math.min(d / 190, 1.35);
    bend = 22 * Math.sin(u * Math.PI * 0.92) + 0.065 * d;
  } else if (route === 1) {
    const u = Math.min(d / 210, 1.3);
    bend = -28 * Math.sin(u * Math.PI * 0.85) - 0.04 * d;
  } else if (route === 2) {
    bend = -0.14 * d + 1.55 * camp * (w1 + 0.65 * w2 + 0.25 * w3);
  } else {
    const dir = camp >= 0 ? 1 : -1;
    bend = dir * (0.00052 * d * d + 14 * Math.sin(d * 0.014));
  }
  const ripple = camp * (w1 + 0.45 * w2 + 0.18 * w3);
  return x0 + bend + ripple + sway * clamp(d / 150, 0, 1.5);
}

function nextStageIndex(current, total = STAGES.length, delta = 1) {
  return (((current + delta) % total) + total) % total;
}

function parseAutoEvolveSeconds(search) {
  if (!search) return 0;
  const raw = Number(new URLSearchParams(search).get("auto"));
  return Number.isFinite(raw) && raw >= 2 ? raw : 0;
}

function computeWhipSurge(currentSurge, dx, dy) {
  const dist = Math.hypot(dx, dy);
  if (dist <= 45) return currentSurge;
  return clamp(currentSurge + clamp((dist - 45) / 260, 0, 0.72), 0, 1);
}

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

function sm(x) {
  const u = clamp(x, 0, 1);
  return u * u * (3 - 2 * u);
}

function smf(a, b, x) {
  return sm((x - a) / Math.max(b - a, 1e-6));
}

function bump(t, tc, w) {
  const d = (t - tc) / w;
  return Math.exp(-d * d);
}

function computeFrameDt(nowMs, lastNowMs) {
  return clamp((nowMs - lastNowMs) * 0.001, 0, 0.033);
}

function damp(current, target, lambda, dtSec) {
  if (dtSec <= 0) return current;
  return current + (target - current) * (1 - Math.exp(-lambda * dtSec));
}

function stepSpring(state, target, stiffness, damping, dtSec) {
  if (dtSec <= 0) return state;
  const accel = (target - state.pos) * stiffness - state.vel * damping;
  state.vel += accel * dtSec;
  state.pos += state.vel * dtSec;
  return state;
}

function computeIrisParallax(lx, ly, sx, sy, invIrR, out = {}) {
  // Shallow front Sharingan plane vs deeper anterior-chamber iris fibers
  const ix = lx - sx * 0.028;
  const iy = ly - sy * 0.028;
  const fix = lx - sx * 0.145;
  const fiy = ly - sy * 0.145;
  out.ix = ix;
  out.iy = iy;
  out.rn = Math.sqrt(ix * ix + iy * iy) * invIrR;
  out.fix = fix;
  out.fiy = fiy;
  out.fRn = Math.sqrt(fix * fix + fiy * fiy) * invIrR;
  return out;
}

function createBlinkState() {
  return { elapsed: -1, remaining: 0, nextAt: 2.2 };
}

function pickBlinkCount(rand01) {
  return rand01 < 0.8 ? 1 : 2;
}

function evalBlinkClosure(elapsed) {
  if (elapsed < 0 || elapsed >= 0.24) return 0;
  return elapsed < 0.085
    ? smf(0, 0.085, elapsed)
    : 1 - smf(0.085, 0.24, elapsed);
}

function stepBlinkState(state, t, dtSec, rand01) {
  if (dtSec <= 0) return state;
  if (t >= state.nextAt && state.elapsed < 0) {
    if (state.remaining <= 0) {
      state.remaining = pickBlinkCount(rand01);
    }
    state.elapsed = 0;
  }
  if (state.elapsed >= 0) {
    state.elapsed += dtSec;
    if (state.elapsed >= 0.24) {
      state.elapsed = -1;
      state.remaining = Math.max(0, state.remaining - 1);
      if (state.remaining > 0) {
        state.nextAt = t + 0.075 + rand01 * 0.045;
      } else {
        state.nextAt = t + 2.8 + rand01 * 2.5;
      }
    }
  }
  return state;
}

function shouldTriggerJutsu(rand01) {
  return rand01 >= 0.9; // 1 in 10 possibility
}

function jutsuTypeForMode(mode) {
  if (mode === "itachi") return "amaterasu";
  if (mode === "obito") return "kamui";
  if (mode === "sasuke") return "susanoo";
  return null;
}

function createJutsuState() {
  return { type: null, elapsed: -1, duration: 0 };
}

function triggerJutsu(state, mode, force = false, rand01 = Math.random()) {
  const type = jutsuTypeForMode(mode);
  if (!type || (!force && !shouldTriggerJutsu(rand01))) return false;
  state.type = type;
  state.elapsed = 0;
  state.duration = type === "susanoo" ? 2.5 : type === "kamui" ? 2.2 : 2.1;
  return true;
}

function stepJutsuState(state, dtSec) {
  if (dtSec <= 0 || state.elapsed < 0 || !state.type) return state;
  state.elapsed += dtSec;
  if (state.elapsed >= state.duration) {
    state.type = null;
    state.elapsed = -1;
    state.duration = 0;
  }
  return state;
}

function evalJutsuFrame(state) {
  const out = {
    closure: 0,
    spinBoost: 0,
    zoomBoost: 0,
    surge: 0,
    kamuiWarp: 0,
    amaterasuFlare: 0,
    sideBleed: 0,
    sideFade: 0,
  };
  if (!state || state.elapsed < 0 || !state.type) return out;
  const t = state.elapsed;

  if (state.type === "amaterasu") {
    // Shut eye tight -> hold tense beat -> snap wide open as black flames ignite + eye bleeds
    if (t < 0.16) out.closure = smf(0, 0.16, t);
    else if (t < 0.62) out.closure = 1;
    else if (t < 0.76) out.closure = 1 - smf(0.62, 0.76, t);
    const burn = t > 0.62 ? bump(t, 1.05, 0.45) : 0;
    out.amaterasuFlare = burn;
    out.spinBoost = burn * 14;
    out.zoomBoost = burn * 0.085;
    out.surge = burn;
    return out;
  }

  if (state.type === "kamui") {
    // Shut & focus -> snap open as space-time warps into a high-speed clockwise vortex
    if (t < 0.14) out.closure = smf(0, 0.14, t);
    else if (t < 0.5) out.closure = 1;
    else if (t < 0.64) out.closure = 1 - smf(0.5, 0.64, t);
    const vortex = t > 0.52 ? bump(t, 1.25, 0.5) : 0;
    out.kamuiWarp = vortex;
    out.spinBoost = vortex * 18;
    out.zoomBoost = -vortex * 0.055;
    out.surge = vortex * 0.85;
    return out;
  }

  if (state.type === "susanoo") {
    // Tense strain squint -> fierce glare tearing twin lines of blood from both eye sides
    if (t < 0.22) out.closure = 0.56 * smf(0, 0.22, t);
    else if (t < 0.42) out.closure = 0.56 * (1 - smf(0.22, 0.42, t));
    const power = t > 0.24 ? bump(t, 0.85, 0.58) : 0;
    out.spinBoost = power * 10;
    out.zoomBoost = power * 0.05;
    out.surge = power;
    if (t > 0.28) {
      out.sideBleed = smf(0.28, 1.25, t);
      out.sideFade = 1 - smf(1.85, 2.5, t);
    }
    return out;
  }

  return out;
}

function makeRng(seed) {
  let a = seed >>> 0;
  return function rng() {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function computeGazeAngles(nx, ny) {
  const yaw = clamp(Math.atan2(nx, 0.54) * 0.92, -0.54, 0.54);
  const pitch = clamp(Math.atan2(ny, 0.56) * 0.78, -0.34, 0.36);
  return { yaw, pitch };
}

function computeCorneaLights(ex, ey, er, yaw, pitch) {
  const shiftX = Math.sin(yaw) * er * 0.38;
  const shiftY = Math.sin(pitch) * er * 0.34;
  const foreshortenX = Math.max(0.68, 1 - Math.abs(yaw) * 0.45);
  const foreshortenY = Math.max(0.72, 1 - Math.abs(pitch) * 0.45);

  return {
    hl1X: ex + shiftX - 0.18 * er * foreshortenX,
    hl1Y: ey + shiftY - 0.18 * er * foreshortenY,
    hl2X: ex + shiftX + 0.16 * er * foreshortenX,
    hl2Y: ey + shiftY + 0.15 * er * foreshortenY,
    scaleX: foreshortenX,
    scaleY: foreshortenY,
  };
}

function sampleBilinear(arr, w, h, x, y, wrapX = false) {
  const x0 = x | 0;
  const y0 = clamp(y | 0, 0, h - 1);
  const fx = x - x0;
  const fy = clamp(y - y0, 0, 1);
  const cx0 = wrapX ? ((x0 % w) + w) % w : clamp(x0, 0, w - 1);
  const cx1 = wrapX ? (cx0 + 1) % w : clamp(cx0 + 1, 0, w - 1);
  const cy1 = y0 + 1 < h ? y0 + 1 : h - 1;

  const r0 = y0 * w;
  const r1 = cy1 * w;
  const v00 = arr[r0 + cx0];
  const v10 = arr[r0 + cx1];
  const v01 = arr[r1 + cx0];
  const v11 = arr[r1 + cx1];
  return (v00 + (v10 - v00) * fx) * (1 - fy) + (v01 + (v11 - v01) * fx) * fy;
}

function lidAtX(x, ex, ey, er, hw, op, pitch) {
  const xn = clamp((x - ex) / hw, -1, 1);
  const inX = Math.abs(x - ex) < hw;
  const b = clamp(1 - xn * xn, 0, 1);
  const au = Math.pow(b, 0.8) * (1 - 0.08 * xn + 0.05 * Math.sin(Math.PI * xn));
  const al = Math.pow(b, 0.86) * (1 + 0.07 * xn);
  const my = ey - 10 * SCALE * xn * (1 - 0.3 * b);
  const b07 = Math.pow(b, 0.7);
  const uy = my - er * 0.43 * au * op + pitch * er * 0.24 * b07;
  const ly = my + er * 0.285 * al * (0.58 + 0.42 * op) + pitch * er * 0.08 * b07;
  const s = 0.5 * (uy + ly);
  return {
    xn,
    inX,
    upY: Math.min(uy, s),
    loY: Math.max(ly, s),
    midY: my,
  };
}

function isPointInTomoe(lx, ly, angle, orbitR, cosVal, sinVal) {
  const c = cosVal !== undefined ? cosVal : Math.cos(-angle);
  const s = sinVal !== undefined ? sinVal : Math.sin(-angle);
  const rx = lx * c - ly * s;
  const ry = lx * s + ly * c;

  // Rounded tomoe head centered on the orbit circle
  const hy = ry + orbitR;
  const headDist = Math.sqrt(rx * rx + hy * hy);
  let mask = 1 - sm((headDist - 0.1) / 0.025);

  // Tapered comma tail trailing counter-clockwise behind the clockwise-leading head
  const r = Math.sqrt(rx * rx + ry * ry);
  const theta = Math.atan2(-rx, -ry);
  if (theta > 0 && theta < 0.68) {
    const t = theta / 0.68;
    const omt = 1 - t;
    const halfW = 0.078 * Math.pow(omt, 0.85) + 0.008 * omt;
    const targetR = orbitR - 0.028 * t * t;
    const dTail = Math.abs(r - targetR);
    if (dTail <= halfW + 0.02) {
      mask = Math.max(mask, 1 - sm((dTail - halfW) / 0.022));
    }
  }
  return mask;
}

const COS_120 = -0.5;
const SIN_120 = 0.8660254037844386;

function updateSpinTrig(trig, spinAngle) {
  const c0 = Math.cos(spinAngle);
  const s0 = Math.sin(spinAngle);
  trig.c = c0;
  trig.s = s0;
  trig.c3[0] = c0;
  trig.s3[0] = s0;
  trig.c3[1] = c0 * COS_120 - s0 * SIN_120;
  trig.s3[1] = s0 * COS_120 + c0 * SIN_120;
  trig.c3[2] = c0 * COS_120 + s0 * SIN_120;
  trig.s3[2] = s0 * COS_120 - c0 * SIN_120;
}

function sampleSharinganMask(
  ixNorm,
  iyNorm,
  rn,
  theta,
  pr,
  stage,
  spinAngle,
  hoverBlend = 0,
  trig = null
) {
  if (stage.mode === "human" || stage.mode === "base") {
    // Sync round pupil (mouse outside eye) -> vertical line slit (mouse inside eye)
    const h = clamp(hoverBlend, 0, 1);
    if (h <= 0.005) {
      return 1 - sm((rn - pr) / 0.042);
    }
    const sh = pr + (0.89 - pr) * h;
    const sw = pr + (0.13 - pr) * h;
    const expPow = 0.5 + 0.9 * h;
    const yt = Math.abs(iyNorm) / sh;
    if (yt >= 1.04) return 0;
    const hws = sw * Math.pow(clamp(1 - yt * yt, 0, 1), expPow);
    const sd = Math.abs(ixNorm) / Math.max(hws, 1e-4);
    return 1 - sm((sd - 0.88) / (0.042 + 0.2 * h));
  }

  if (stage.mode === "slit") {
    const sh = 0.89;
    const sw = 0.13;
    const yt = Math.abs(iyNorm) / sh;
    const hws = sw * Math.pow(clamp(1 - yt * yt, 0, 1), 1.4);
    const sd = Math.abs(ixNorm) / Math.max(hws, 1e-4);
    return yt < 1.02 ? 1 - sm((sd - 0.88) / 0.24) : 0;
  }

  if (stage.mode === "itachi") {
    if (rn <= 0.145) return 0;
    const centerRing = sm((rn - 0.145) / 0.024);
    if (rn >= 0.875) return sm((rn - 0.85) / 0.028);

    let shape = rn <= 0.3 ? 1 - sm((rn - 0.26) / 0.04) : 0;
    const span = (Math.PI * 2) / 3;

    for (let k = 0; k < 3; k += 1) {
      let ca;
      let sa;
      if (trig) {
        ca = trig.c3[k];
        sa = trig.s3[k];
      } else {
        const a = spinAngle + k * span;
        ca = Math.cos(a);
        sa = Math.sin(a);
      }
      const rx = ixNorm * ca + iyNorm * sa;
      const s = -(ixNorm * -sa + iyNorm * ca);
      if (s >= -0.05 && s <= 0.92) {
        const u = clamp(s / 0.91, 0, 1);
        const xMid = -0.15 * Math.sin(u * Math.PI) + 0.19 * u * u;
        const halfW = 0.29 * Math.pow(1 - u, 1.12) + 0.024 * (1 - u);
        const dx = Math.abs(rx - xMid);
        if (dx <= halfW + 0.024) {
          const edge = 1 - sm((dx - (halfW - 0.008)) / 0.032);
          const tip = 1 - sm((s - 0.88) / 0.04);
          shape = Math.max(shape, edge * tip);
        }
      }
    }
    return shape * centerRing;
  }

  if (stage.mode === "obito") {
    if (rn <= 0.165) return 0;
    const centerRing = sm((rn - 0.165) / 0.025);
    if (rn >= 0.87) return sm((rn - 0.845) / 0.03);

    const dRing = (rn - 0.63) / 0.022;
    const innerRing = fastExpNeg(dRing * dRing);
    const hub = rn <= 0.34 ? centerRing * (1 - sm((rn - 0.29) / 0.05)) : 0;
    const t = clamp((rn - 0.2) / 0.68, 0, 1);
    const tPow = Math.pow(t, 0.72);
    const leftEdge = -0.56 + 0.44 * tPow;
    const rightEdge = 0.54 - 0.44 * tPow;
    const span = (Math.PI * 2) / 3;
    const rot = theta - spinAngle;

    let arm = 0;
    for (let k = 0; k < 3; k += 1) {
      const rel = Math.atan2(
        Math.sin(rot - k * span),
        Math.cos(rot - k * span)
      );

      if (rn >= 0.18 && rel >= leftEdge - 0.03 && rel <= rightEdge + 0.03) {
        const eIn = sm((rel - (leftEdge - 0.03)) / 0.04);
        const eOut = 1 - sm((rel - (rightEdge - 0.01)) / 0.04);
        arm = Math.max(arm, eIn * eOut);
      }

      if (rel >= 0.02 && rel <= 1.18) {
        const u = clamp((rel - 0.02) / 1.16, 0, 1);
        const rInner = 0.53 + 0.1 * u * Math.sqrt(u);
        const rOuter = 0.79 - 0.15 * Math.pow(u, 0.9);
        if (rn >= rInner - 0.025 && rn <= rOuter + 0.025) {
          const rIn = sm((rn - (rInner - 0.025)) / 0.03);
          const rOut = 1 - sm((rn - (rOuter - 0.005)) / 0.03);
          const tipFade = 1 - sm((u - 0.92) / 0.08);
          arm = Math.max(arm, rIn * rOut * Math.max(tipFade, innerRing));
        }
      }
    }
    return Math.max(hub, innerRing * centerRing, arm * centerRing);
  }

  if (stage.mode === "sasuke") {
    if (rn <= 0.155) return 0;
    const centerRing = sm((rn - 0.155) / 0.022);
    if (rn >= 0.94) return 1;

    const ca = trig ? trig.c : Math.cos(-spinAngle);
    const sa = trig ? -trig.s : Math.sin(-spinAngle);
    const lx = ixNorm * ca - iyNorm * sa;
    const ly = ixNorm * sa + iyNorm * ca;

    // Three intersecting pointed vesica-piscis lenses at 0, 60, and 120 deg
    const L = 0.94;
    const W = 0.40;
    const Rc = (L * L + W * W) / (2 * W);
    const off = Rc - W;
    let insideStar = 0;
    let starLines = 0;
    for (let k = 0; k < 3; k += 1) {
      const ang = (k * Math.PI) / 3;
      const c = Math.cos(ang);
      const s = Math.sin(ang);
      const u = lx * c + ly * s;
      const v = -lx * s + ly * c;
      const au = Math.abs(u) + off;
      const dArc = Math.sqrt(au * au + v * v) - Rc;
      const inL = 1 - sm(dArc / 0.022);
      const lineL = 1 - sm((Math.abs(dArc) - 0.011) / 0.011);
      if (inL > insideStar) insideStar = inL;
      if (lineL > starLines) starLines = lineL;
    }

    // Three inner black choku-tomoe blades pointing to 10:00, 2:00, and 6:00
    let blades = 0;
    const bladeAngles = [-Math.PI / 3, Math.PI / 3, Math.PI];
    for (let k = 0; k < 3; k += 1) {
      const ang = bladeAngles[k];
      const c = Math.cos(ang);
      const s = Math.sin(ang);
      const along = lx * s - ly * c;
      if (along >= 0.08 && along <= 0.67) {
        const perp = Math.abs(lx * c + ly * s);
        const t = clamp((along - 0.14) / 0.49, 0, 1);
        const halfW = 0.135 * Math.pow(1 - t, 0.72);
        if (perp <= halfW + 0.022) {
          const edge = 1 - sm((perp - halfW) / 0.02);
          const tip = 1 - sm((along - 0.61) / 0.026);
          const b = edge * tip;
          if (b > blades) blades = b;
        }
      }
    }

    const limbus = sm((rn - 0.92) / 0.032);
    return clamp(Math.max(1 - insideStar, starLines, blades * centerRing, limbus), 0, 1);
  }

  if (stage.mode === "shisui") {
    if (rn <= 0.085) return 1;
    const centerDot = 1 - sm((rn - 0.085) / 0.018);
    if (rn <= 0.215) return centerDot;
    const centerRing = sm((rn - 0.215) / 0.02);
    if (rn >= 0.94) return 1;

    const ca = trig ? trig.c : Math.cos(-spinAngle);
    const sa = trig ? -trig.s : Math.sin(-spinAngle);
    const lx = ixNorm * ca - iyNorm * sa;
    const ly = ixNorm * sa + iyNorm * ca;

    // Central rotated square core joining all 4 pinwheel blade bases seamlessly
    const uSq = 0.3567 * lx + 0.9342 * ly;
    const vSq = 0.9342 * lx - 0.3567 * ly;
    const dSq = Math.max(Math.abs(uSq), Math.abs(vSq)) - 0.295;
    let body = 1 - sm(dSq / 0.022);

    // 4 sharp concave-edged ninja pinwheel blades rotating clockwise
    for (let k = 0; k < 4; k += 1) {
      const ang = (k * Math.PI) / 2;
      const c = Math.cos(ang);
      const s = Math.sin(ang);
      const rx = lx * c + ly * s;
      const ry = -lx * s + ly * c;
      if (ry < 0.05) {
        const tL = clamp((rx + 0.38) / 0.54, 0, 1);
        const tR = clamp((-ry - 0.38) / 0.54, 0, 1);
        // Concave sweeping left edge (-0.38, -0.17) -> (+0.16, -0.92)
        const dL = -0.8115 * (rx - 0.16) - 0.5843 * (ry + 0.92) + 0.032 * Math.sin(tL * Math.PI);
        // Slightly concave step edge (+0.17, -0.38) -> (+0.16, -0.92)
        const dR = 0.9998 * (rx - 0.16) - 0.0185 * (ry + 0.92) + 0.022 * Math.sin(tR * Math.PI);
        const dBase = 0.27 + 0.3567 * rx + 0.9342 * ry;
        const dBlade = Math.max(dL, dR, dBase);
        const mBlade = 1 - sm(dBlade / 0.022);
        if (mBlade > body) body = mBlade;
      }
    }

    const outerRim = sm((rn - 0.90) / 0.022);
    return clamp(Math.max(centerDot, body * centerRing, outerRim), 0, 1);
  }

  if (stage.mode === "madara") {
    if (rn <= 0.17) return 1;
    if (rn >= 0.945) return 1;

    const span = (Math.PI * 2) / 3;
    const orbitR = 0.49;
    const diskRed = 1 - sm((rn - 0.53) / 0.026);
    let crescentRed = 0;
    let ringBlack = 0;
    let stemBlack = 0;
    let dotRed = 0;

    for (let k = 0; k < 3; k += 1) {
      let ca;
      let sa;
      if (trig) {
        ca = trig.c3[k];
        sa = trig.s3[k];
      } else {
        const ang = spinAngle + k * span;
        ca = Math.cos(ang);
        sa = Math.sin(ang);
      }
      const cx = orbitR * sa;
      const cy = -orbitR * ca;
      const dxC = ixNorm - cx;
      const dyC = iyNorm - cy;
      const dCircle = Math.sqrt(dxC * dxC + dyC * dyC);

      const dot = 1 - sm((dCircle - 0.145) / 0.022);
      const ring = 1 - sm((dCircle - 0.225) / 0.022);
      if (dot > dotRed) dotRed = dot;
      if (ring > ringBlack) ringBlack = ring;

      // Relative angle from ang where ang=0 points to 12 o'clock (ix=0, iy=-1)
      const rel = Math.atan2(ixNorm * ca + iyNorm * sa, ixNorm * sa - iyNorm * ca);
      const arcAng = 1 - sm((Math.abs(rel) - 0.71) / 0.035);
      const arcRad = sm((rn - 0.69) / 0.024) * (1 - sm((rn - 0.94) / 0.024));
      const cVal = arcAng * arcRad;
      if (cVal > crescentRed) crescentRed = cVal;

      // Counter-clockwise black bridge linking each ring cleanly to the -60 deg gap without clipping its crescent
      if (rel <= -0.58 && rel >= -1.16) {
        const sAng = sm((rel + 1.16) / 0.04) * (1 - sm((rel + 0.58) / 0.04));
        const sRad = sm((rn - 0.515) / 0.026);
        const stVal = sAng * sRad;
        if (stVal > stemBlack) stemBlack = stVal;
      }
    }

    let red = Math.max(diskRed, crescentRed);
    red *= 1 - Math.max(ringBlack, stemBlack);
    red = Math.max(red, dotRed);
    red *= sm((rn - 0.17) / 0.022);
    return clamp(1 - red, 0, 1);
  }

  if (stage.mode === "indra") {
    if (rn <= 0.085) return 1;
    if (rn >= 0.915) return 1;
    // Single uniform Archimedean black spiral winding clockwise outward from the center bulb
    const r0 = 0.07;
    const pitch = 0.295;
    const u = (((theta - spinAngle + Math.PI * 0.5) / (Math.PI * 2)) % 1 + 1) % 1;
    const nEst = Math.floor((rn - r0) / pitch);
    let minDist = Infinity;
    for (let dn = -1; dn <= 1; dn += 1) {
      const n = nEst + dn;
      if (n < 0) continue;
      const rc = r0 + pitch * (n + u);
      const d = Math.abs(rn - rc);
      if (d < minDist) minDist = d;
    }
    const dot = 1 - sm((rn - 0.085) / 0.018);
    const coil = 1 - sm((minDist - 0.036) / 0.018);
    const outerRim = sm((rn - 0.895) / 0.022);
    return clamp(Math.max(dot, coil, outerRim), 0, 1);
  }

  if (stage.mode === "izuna") {
    if (rn <= 0.09) return 0;
    if (rn >= 0.915) return 1;
    const centerEdge = sm((rn - 0.09) / 0.018);
    if (rn <= 0.615) return centerEdge;

    let bar = 0;
    const span = (Math.PI * 2) / 3;
    for (let k = 0; k < 3; k += 1) {
      let ca;
      let sa;
      if (trig) {
        ca = trig.c3[k];
        sa = trig.s3[k];
      } else {
        const ang = spinAngle + k * span;
        ca = Math.cos(ang);
        sa = Math.sin(ang);
      }
      // Bold parallel-sided bars matching center circle visual diameter
      const along = ixNorm * sa - iyNorm * ca;
      if (along > 0.45) {
        const perp = Math.abs(ixNorm * ca + iyNorm * sa);
        const edge = 1 - sm((perp - 0.165) / 0.02);
        if (edge > bar) bar = edge;
      }
    }
    const innerHub = 1 - sm((rn - 0.635) / 0.022);
    const outerRim = sm((rn - 0.895) / 0.022);
    return clamp(Math.max(innerHub * centerEdge, bar, outerRim), 0, 1);
  }

  let mask = 1 - sm((rn - Math.min(pr, 0.24)) / 0.04);

  if (stage.mode === "tomoe") {
    const orbitR = 0.58;
    // Crisp circular orbit line connecting all tomoe as they turn along the ring
    const ring = 1 - sm((Math.abs(rn - orbitR) - 0.018) / 0.02);
    mask = Math.max(mask, ring);
    for (let i = 0; i < stage.tomoeCount; i += 1) {
      const a = spinAngle + (i * Math.PI * 2) / stage.tomoeCount;
      let tm;
      if (trig && stage.tomoeCount === 3) {
        tm = isPointInTomoe(ixNorm, iyNorm, a, orbitR, trig.c3[i], -trig.s3[i]);
      } else if (trig && stage.tomoeCount === 2) {
        const sign = i === 0 ? 1 : -1;
        tm = isPointInTomoe(ixNorm, iyNorm, a, orbitR, trig.c * sign, -trig.s * sign);
      } else if (trig && stage.tomoeCount === 1) {
        tm = isPointInTomoe(ixNorm, iyNorm, a, orbitR, trig.c, -trig.s);
      } else {
        tm = isPointInTomoe(ixNorm, iyNorm, a, orbitR);
      }
      if (tm > mask) mask = tm;
    }
  }

  return mask;
}

function buildVeins(size = 256) {
  const rng = makeRng(42);
  const raw = new Float32Array(size * size);
  const mid = size * 0.5;

  function drawSeg(x0, y0, x1, y1, val, width) {
    const dist = Math.hypot(x1 - x0, y1 - y0);
    const steps = Math.max(1, Math.ceil(dist * 1.5));
    const r = Math.max(0.6, width * 0.5);
    for (let s = 0; s <= steps; s += 1) {
      const t = s / steps;
      const px = x0 + (x1 - x0) * t;
      const py = y0 + (y1 - y0) * t;
      const xMin = Math.max(0, Math.floor(px - r));
      const xMax = Math.min(size - 1, Math.ceil(px + r));
      const yMin = Math.max(0, Math.floor(py - r));
      const yMax = Math.min(size - 1, Math.ceil(py + r));
      for (let yy = yMin; yy <= yMax; yy += 1) {
        for (let xx = xMin; xx <= xMax; xx += 1) {
          if ((xx - px) * (xx - px) + (yy - py) * (yy - py) <= r * r) {
            const idx = yy * size + xx;
            if (val > raw[idx]) raw[idx] = val;
          }
        }
      }
    }
  }

  function trace(x, y, ang, steps, width, depth) {
    for (let s = 0; s < steps; s += 1) {
      ang += (rng() + rng() - 1) * 0.25;
      const toC = Math.atan2(mid - y, mid - x);
      const diff = ((toC - ang + Math.PI) % (2 * Math.PI)) - Math.PI;
      ang += 0.1 * (diff < -Math.PI ? diff + 2 * Math.PI : diff);
      const sl = 2.8 + rng() * 1.8;
      const nx = x + Math.cos(ang) * sl;
      const ny = y + Math.sin(ang) * sl;
      if (Math.hypot(nx - mid, ny - mid) / mid < 0.42) break;

      const c = clamp(0.88 * (1 - 0.22 * depth), 0.18, 1);
      const w = Math.max(0.8, width * (1 - 0.56 * (s / steps)));
      drawSeg(x, y, nx, ny, c, w);
      if (depth < 2 && s > 3 && rng() < 0.2) {
        const fk = ang + (rng() < 0.5 ? -1 : 1) * (0.38 + rng() * 0.34);
        trace(
          nx,
          ny,
          fk,
          Math.max(6, Math.floor((steps - s) * 0.72)),
          Math.max(0.8, w * 0.64),
          depth + 1
        );
      }
      x = nx;
      y = ny;
    }
  }

  for (let k = 0; k < 40; k += 1) {
    let ba = (k / 40) * 2 * Math.PI + (rng() - 0.5) * 0.16;
    if (Math.abs(Math.sin(ba)) > 0.78 && k % 2 === 0) {
      ba += Math.sign(Math.cos(ba) || 1) * 0.55;
    }
    const rd = mid * (0.86 + rng() * 0.16);
    const sx = mid + Math.cos(ba) * rd;
    const sy = mid + Math.sin(ba) * rd;
    trace(
      sx,
      sy,
      ba + Math.PI + (rng() - 0.5) * 0.64,
      24 + Math.floor(rng() * 18),
      1.4 + rng() * 0.8,
      0
    );
  }

  const out = new Float32Array(size * size);
  for (let y = 1; y < size - 1; y += 1) {
    for (let x = 1; x < size - 1; x += 1) {
      const i = y * size + x;
      const sum =
        raw[i] * 4 + raw[i - 1] + raw[i + 1] + raw[i - size] + raw[i + size];
      out[i] = clamp((sum / 8) * 1.48, 0, 1);
    }
  }
  return { size, data: out };
}

function buildIris(nr = 128, nt = 256) {
  const rng = makeRng(77);
  const fib = new Float32Array(nr * nt);
  const coll = new Float32Array(nr * nt);
  const crypt = new Float32Array(nr * nt);
  const fur = new Float32Array(nr * nt);

  const bands = [
    [18, 0.22, rng() * 6.283, 1.5 + rng() * 3],
    [31, 0.25, rng() * 6.283, 1.5 + rng() * 3],
    [47, 0.23, rng() * 6.283, 1.5 + rng() * 3],
    [71, 0.2, rng() * 6.283, 1.5 + rng() * 3],
    [103, 0.14, rng() * 6.283, 1.5 + rng() * 3],
    [139, 0.1, rng() * 6.283, 1.5 + rng() * 3],
  ];

  const crypts = [];
  for (let i = 0; i < 26; i += 1) {
    crypts.push([
      rng() * 6.283,
      0.28 + rng() * 0.4,
      0.055 + rng() * 0.065,
      0.065 + rng() * 0.075,
    ]);
  }

  let minF = Infinity;
  let maxF = -Infinity;
  for (let ri = 0; ri < nr; ri += 1) {
    const r = ri / (nr - 1);
    for (let ti = 0; ti < nt; ti += 1) {
      const th = (ti / nt) * Math.PI * 2;
      const idx = ri * nt + ti;
      const warp =
        0.046 * Math.sin(th * 7 + r * 5.2) +
        0.026 * Math.sin(th * 13 - r * 7.8) +
        0.015 * Math.cos(th * 23 + r * 3.5);
      const tw = th + warp * (0.25 + 0.75 * r);

      let fVal = 0;
      for (let b = 0; b < bands.length; b += 1) {
        const [freq, amp, ph, rf] = bands[b];
        fVal += amp * (0.5 + 0.5 * Math.cos(tw * freq + ph + r * rf));
      }
      fib[idx] = fVal;
      if (fVal < minF) minF = fVal;
      if (fVal > maxF) maxF = fVal;

      const rCol =
        0.33 + 0.048 * Math.sin(th * 9 + 0.4) + 0.026 * Math.sin(th * 17 - 1.1);
      coll[idx] = Math.exp(-Math.pow((r - rCol) / 0.05, 2));

      let cryMax = 0;
      for (let c = 0; c < crypts.length; c += 1) {
        const [ct, cr, wr, wt] = crypts[c];
        const dt = Math.abs(((th - ct + Math.PI) % (2 * Math.PI)) - Math.PI);
        const d = Math.hypot((r - cr) / wr, dt / wt);
        const val = Math.exp(-Math.pow(d, 2.2) * 2.8);
        if (val > cryMax) cryMax = val;
      }
      crypt[idx] = cryMax;

      const furWave = Math.pow(
        0.5 + 0.5 * Math.sin(r * 38 + 1.2 * Math.sin(th * 5)),
        4
      );
      fur[idx] =
        furWave * sm((r - 0.58) / 0.22) * (1 - sm((r - 0.9) / 0.1));
    }
  }

  const spanF = Math.max(maxF - minF, 1e-5);
  for (let i = 0; i < fib.length; i += 1) {
    fib[i] = clamp(Math.pow((fib[i] - minF) / spanF, 1.18), 0, 1);
  }
  return { nr, nt, fib, coll, crypt, fur };
}

function buildSkin(cols, rows) {
  const fbm = new Float32Array(cols * rows);
  const cracks = new Float32Array(cols * rows);
  const stitch = new Float32Array(cols * rows);

  function waveLayer(seed, freq) {
    const r = makeRng(seed);
    const waves = [];
    for (let i = 0; i < 7; i += 1) {
      const a = r() * 6.283;
      const ph = r() * 6.283;
      waves.push([freq * Math.cos(a), freq * Math.sin(a), ph]);
    }
    return waves;
  }

  const w1 = waveLayer(3, 2.2 * 1.4);
  const w2 = waveLayer(7, 2.2 * 3.1);
  const w3 = waveLayer(13, 2.2 * 6.4);

  function evalWave(waves, nx, ny) {
    let s = 0;
    for (let i = 0; i < waves.length; i += 1) {
      s += Math.sin(waves[i][0] * nx + waves[i][1] * ny + waves[i][2]);
    }
    return 0.5 + s / (waves.length * 0.72);
  }

  for (let r = 0; r < rows; r += 1) {
    const py = (r + 0.5) * CELL_H;
    for (let c = 0; c < cols; c += 1) {
      const px = (c + 0.5) * CELL_W;
      const nx = (px - EX) / (260 * SCALE);
      const ny = (py - EY) / (260 * SCALE);
      fbm[r * cols + c] =
        0.55 * evalWave(w1, nx, ny) +
        0.3 * evalWave(w2, nx, ny) +
        0.15 * evalWave(w3, nx, ny);
    }
  }

  const rng = makeRng(19);
  const crackSeeds = [
    [245, 325, -2.25],
    [360, 285, -1.78],
    [745, 310, -0.82],
    [825, 395, -0.45],
    [175, 595, 2.75],
    [900, 610, 0.38],
    [295, 765, 2.12],
    [455, 805, 1.65],
    [675, 795, 1.18],
    [815, 745, 0.72],
  ];

  function stampGrid(arr, gx, gy, val, rad = 1.2) {
    const c0 = Math.max(0, Math.floor(gx - rad));
    const c1 = Math.min(cols - 1, Math.ceil(gx + rad));
    const r0 = Math.max(0, Math.floor(gy - rad));
    const r1 = Math.min(rows - 1, Math.ceil(gy + rad));
    for (let rr = r0; rr <= r1; rr += 1) {
      for (let cc = c0; cc <= c1; cc += 1) {
        const d = Math.hypot(cc - gx, rr - gy);
        if (d <= rad) {
          const v = val * (1 - d / (rad + 0.25));
          const idx = rr * cols + cc;
          if (v > arr[idx]) arr[idx] = v;
        }
      }
    }
  }

  for (let i = 0; i < crackSeeds.length; i += 1) {
    const [sx0, sy0, a0] = crackSeeds[i];
    let x = EX + (sx0 - 540) * SCALE * 1.28;
    let y = EY + (sy0 - 548) * SCALE;
    let a = a0;
    for (let s = 0; s < 15; s += 1) {
      a += (rng() + rng() - 1) * 0.38;
      const nx = x + Math.cos(a) * 14 * SCALE;
      const ny = y + Math.sin(a) * 14 * SCALE;
      const val = 0.82 * (1 - s / 16);
      for (let t = 0; t <= 4; t += 1) {
        stampGrid(
          cracks,
          (x + (nx - x) * (t / 4)) / CELL_W,
          (y + (ny - y) * (t / 4)) / CELL_H,
          val,
          1.3
        );
      }
      x = nx;
      y = ny;
    }
  }

  const pts = [];
  for (let k = 0; k < 25; k += 1) {
    const px = EX - 230 + (460 * k) / 24;
    const py =
      (868 + 42 * Math.sin((Math.PI * k) / 24) + 7 * Math.sin(k * 0.38)) * SCALE;
    pts.push([px, py]);
    if (k > 0) {
      const [px0, py0] = pts[k - 1];
      for (let t = 0; t <= 4; t += 1) {
        stampGrid(
          stitch,
          (px0 + (px - px0) * (t / 4)) / CELL_W,
          (py0 + (py - py0) * (t / 4)) / CELL_H,
          0.7,
          1.1
        );
      }
    }
  }
  for (let k = 3; k < 22; k += 3) {
    const [px, py] = pts[k];
    const tl = 2.6 * Math.sin(k * 0.7) * SCALE;
    const dx = 2.4 * SCALE + tl;
    const dy = 5.5 * SCALE;
    for (let t = -3; t <= 3; t += 1) {
      const u = t / 3;
      stampGrid(stitch, (px + dx * u) / CELL_W, (py + dy * u) / CELL_H, 1.0, 1.2);
    }
  }

  return { fbm, cracks, stitch };
}

function buildLashes() {
  const rng = makeRng(101);
  const up = [];
  const lo = [];
  for (let i = 0; i < 30; i += 1) {
    const xn = -0.82 + (1.7 * i) / 29;
    const ln =
      ((46 + 38 * Math.pow(0.5 + 0.5 * xn, 1.15)) * (1 - 0.4 * xn * xn) +
        (-5 + rng() * 11)) *
      SCALE;
    up.push([xn, ln]);
  }
  for (let i = 0; i < 20; i += 1) {
    const xn = -0.76 + (1.58 * i) / 19;
    const ln =
      ((24 + 19 * (0.5 + 0.5 * xn)) * (1 - 0.38 * xn * xn) +
        (-3 + rng() * 7)) *
      SCALE;
    lo.push([xn, ln]);
  }
  return { up, lo };
}

if (typeof document !== "undefined") {
  const canvas = document.getElementById("eye-canvas");
  // Keep compositor VSync intact so Lively Wallpaper / Windows DWM never tears mid-scanout
  const ctx = canvas.getContext("2d", { alpha: false });
  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");

  const srcCanvas = document.createElement("canvas");
  srcCanvas.width = WIDTH;
  srcCanvas.height = TOP;
  const srcCtx = srcCanvas.getContext("2d", { alpha: false });
  const imgData = srcCtx.createImageData(WIDTH, TOP);
  const pixels = imgData.data;
  const pixels32 = new Uint32Array(pixels.buffer);

  const endianCheck = new Uint32Array(1);
  new Uint8ClampedArray(endianCheck.buffer)[3] = 255;
  const ALPHA_MASK = endianCheck[0];
  const LITTLE_ENDIAN = ALPHA_MASK === 0xff000000;

  const bloomCanvas = document.createElement("canvas");
  bloomCanvas.width = Math.floor(WIDTH / 6);
  bloomCanvas.height = Math.floor(TOP / 6);
  const bloomCtx = bloomCanvas.getContext("2d", { alpha: false });

  const bloomWideCanvas = document.createElement("canvas");
  bloomWideCanvas.width = Math.floor(WIDTH / 14);
  bloomWideCanvas.height = Math.floor(TOP / 14);
  const bloomWideCtx = bloomWideCanvas.getContext("2d", { alpha: false });

  const veins = buildVeins(256);
  const iris = buildIris(128, 256);
  const skin = buildSkin(COLS, ROWS);
  const lashes = buildLashes();

  const ditherRng = makeRng(11);
  const dither = new Float32Array(ROWS * COLS);
  for (let i = 0; i < dither.length; i += 1) dither[i] = ditherRng();

  const edgeXCol = new Float32Array(COLS);
  const edgeYRow = new Float32Array(ROWS);
  const sockGrid = new Float32Array(ROWS * COLS);
  const invSockX = 1 / (640 * SCALE * EYE_ZOOM);
  const invSockY = 1 / (440 * SCALE * EYE_ZOOM);
  for (let c = 0; c < COLS; c += 1) {
    const px = (c + 0.5) * CELL_W;
    edgeXCol[c] = sm(Math.min(px, WIDTH - px) / (20 * SCALE));
  }
  for (let r = 0; r < ROWS; r += 1) {
    const py = (r + 0.5) * CELL_H;
    edgeYRow[r] = sm(Math.min(py, TOP - py) / (20 * SCALE));
    const sy = (py - EY) * invSockY;
    const sy2 = sy * sy;
    const rowOff = r * COLS;
    for (let c = 0; c < COLS; c += 1) {
      const sx = ((c + 0.5) * CELL_W - EX) * invSockX;
      const d2 = sx * sx + sy2;
      sockGrid[rowOff + c] = d2 >= 1.0816 ? 0 : 1 - sm((Math.sqrt(d2) - 0.5) / 0.54);
    }
  }

  const colXn = new Float32Array(COLS);
  const colInX = new Uint8Array(COLS);
  const colUpY = new Float32Array(COLS);
  const colLoY = new Float32Array(COLS);
  const colMidY = new Float32Array(COLS);
  const colAm = new Float32Array(COLS);
  const colCarX = new Float32Array(COLS);
  const colSp = new Float32Array(COLS);
  const colSlEdge = new Float32Array(COLS);

  let materialMasks = [];
  const materialMaxIdx = new Uint8Array(6);

  function buildGlyphMasks(fontFamily) {
    const tmp = document.createElement("canvas");
    tmp.width = CELL_W;
    tmp.height = CELL_H;
    const tctx = tmp.getContext("2d");
    const masks = {};
    const allChars = new Set([" "]);
    for (const s of Object.values(MATERIALS)) {
      for (const ch of s) allChars.add(ch);
    }

    for (const ch of allChars) {
      tctx.clearRect(0, 0, CELL_W, CELL_H);
      tctx.fillStyle = "#ffffff";
      tctx.font = `700 ${CELL_H + 1}px ${fontFamily}`;
      tctx.textAlign = "center";
      tctx.textBaseline = "middle";
      tctx.fillText(ch, CELL_W * 0.5, CELL_H * 0.5 + 0.5);
      const data = tctx.getImageData(0, 0, CELL_W, CELL_H).data;
      const mask = new Float32Array(CELL_W * CELL_H);
      for (let i = 0; i < mask.length; i += 1) {
        mask[i] = data[i * 4 + 3] / 255;
      }
      masks[ch] = mask;
    }

    const nextMats = [];
    for (let m = 1; m <= 5; m += 1) {
      const ramp = MATERIALS[m];
      materialMaxIdx[m] = ramp.length - 1;
      const arr = new Array(ramp.length);
      for (let i = 0; i < ramp.length; i += 1) {
        arr[i] = masks[ramp[i]];
      }
      nextMats[m] = arr;
    }
    materialMasks = nextMats;
  }

  buildGlyphMasks('"CrimsonMono", monospace');
  if (document.fonts && document.fonts.load) {
    document.fonts
      .load(`700 ${CELL_H + 1}px "CrimsonMono"`)
      .then(() => {
        buildGlyphMasks('"CrimsonMono", monospace');
        if (reducedMotion.matches) scheduleStaticRender();
      })
      .catch(() => {});
  }

  let stageIndex = 0;
  let targetCursX = EX;
  let targetCursY = EY;
  let pointerInside = false;
  let hoverBlend = 0;
  let crimsonBlend = 1;
  let spinAngle = 0;
  let spinVel = 0.65;

  // Immediate damped gaze (zero rubbery delay) + springs for physical recoil/tears
  let gazeX = 0;
  let gazeY = 0;
  const recoilXSpring = { pos: 0, vel: 0 };
  const recoilYSpring = { pos: 0, vel: 0 };
  const lidSpring = { pos: 0.96, vel: 0 };
  const zoomSpring = { pos: 1, vel: 0 };
  const tearSwaySpring = { pos: 0, vel: 0 };

  let saccadeX = 0;
  let saccadeY = 0;
  let nextSaccadeAt = 1.4;
  const blinkState = createBlinkState();
  const jutsuState = createJutsuState();
  let glitchTime = 0;
  let tearJolt = 0;
  let surgeLevel = 0;
  let lastClickAt = -10;
  let lastWheelAt = -10;
  const autoEvolveSec = parseAutoEvolveSeconds(window.location.search);
  let nextAutoAt = autoEvolveSec > 0 ? autoEvolveSec : Infinity;
  const tearStates = createTearStates();
  const clicks = [];
  const spinTrig = { c: 1, s: 0, c3: new Float64Array(3), s3: new Float64Array(3) };
  const ripLut = new Float32Array(128);

  // Pre-warm V8 across all Sharingan stage branches at init to prevent first-click JIT hiccups
  for (let pass = 0; pass < 36; pass += 1) {
    for (let s = 0; s < STAGES.length; s += 1) {
      sampleSharinganMask(
        0.2 + (pass & 3) * 0.15,
        -0.35 + (pass & 1) * 0.25,
        0.45,
        0.7,
        0.36,
        STAGES[s],
        0.2,
        0.5,
        spinTrig
      );
    }
  }

  let canvasRect = canvas.getBoundingClientRect();
  let rafId = 0;
  let lastNow = performance.now();
  const startTime = lastNow;

  const lashGrid = new Float32Array(ROWS * COLS);
  let lastLashOp = -1;
  let lastLashPitch = 99;
  let lastLashEx = -99;
  let lastLashEy = -99;
  const tearBaseX = new Float32Array(TEARS.length);
  const tearBaseY = new Float32Array(TEARS.length);
  const sideBaseX = new Float32Array(2);
  const sideBaseY = new Float32Array(2);

  function refreshRect() {
    canvasRect = canvas.getBoundingClientRect();
  }

  function updateAria() {
    canvas.dataset.stage = STAGES[stageIndex].name;
  }

  function scheduleStaticRender() {
    if (!rafId && !document.hidden) {
      rafId = window.requestAnimationFrame(render);
    }
  }

  function canvasCoords(e) {
    if (!canvasRect.width) refreshRect();
    return [
      ((e.clientX - canvasRect.left) / (canvasRect.width || WIDTH)) * WIDTH,
      ((e.clientY - canvasRect.top) / (canvasRect.height || TOP)) * TOP,
    ];
  }

  function triggerClick(cx, cy, delta = 1) {
    const tSec = (performance.now() - startTime) * 0.001;
    if (!reducedMotion.matches && tSec - lastClickAt < 0.36) {
      surgeLevel = 1;
    }
    lastClickAt = tSec;
    if (autoEvolveSec > 0) nextAutoAt = tSec + autoEvolveSec;
    stageIndex = nextStageIndex(stageIndex, STAGES.length, delta);
    updateAria();
    const nextMode = STAGES[stageIndex].mode;
    if (jutsuState.elapsed >= 0 && jutsuTypeForMode(nextMode) !== jutsuState.type) {
      jutsuState.elapsed = -1;
      jutsuState.type = null;
    }
    if (!reducedMotion.matches) {
      triggerJutsu(jutsuState, nextMode, false, Math.random());
    }
    clicks.push({ t: tSec, x: cx, y: cy });
    if (clicks.length > 4) clicks.shift();

    const dx = cx - EX;
    const dy = cy - EY;
    const dist = Math.max(40, Math.sqrt(dx * dx + dy * dy));
    recoilXSpring.vel += (-dx / dist) * 52;
    recoilYSpring.vel += (-dy / dist) * 40;
    lidSpring.vel -= 2.4;
    zoomSpring.vel += 2.2;
    tearSwaySpring.vel += (dx / dist) * 18;
    tearJolt = Math.max(tearJolt, 0.75);
    spinVel += 5.5;
    glitchTime = 0.2;
    scheduleStaticRender();
  }

  let lastClientX = NaN;
  let lastClientY = NaN;

  function onCursorMove(clientX, clientY) {
    if (clientX === lastClientX && clientY === lastClientY) return;
    lastClientX = clientX;
    lastClientY = clientY;
    const w = canvasRect.width || WIDTH;
    const h = canvasRect.height || TOP;
    const px = ((clientX - canvasRect.left) / w) * WIDTH;
    const py = ((clientY - canvasRect.top) / h) * TOP;
    const prevX = targetCursX;
    const prevY = targetCursY;
    targetCursX = px;
    targetCursY = py;
    if (!reducedMotion.matches) {
      surgeLevel = computeWhipSurge(surgeLevel, px - prevX, py - prevY);
    }
    tearSwaySpring.vel += clamp((px - prevX) * 0.08, -8, 8);
    pointerInside =
      clientX >= canvasRect.left &&
      clientX <= canvasRect.right &&
      clientY >= canvasRect.top &&
      clientY <= canvasRect.bottom &&
      Math.hypot((px - EX) / HW, (py - EY) / (ER * 0.45)) < 1.05;
    if (reducedMotion.matches) scheduleStaticRender();
  }

  canvas.addEventListener("click", (e) => {
    const [px, py] = canvasCoords(e);
    triggerClick(px, py, 1);
  });

  canvas.addEventListener("contextmenu", (e) => {
    e.preventDefault();
    const [px, py] = canvasCoords(e);
    triggerClick(px, py, -1);
  });

  window.addEventListener(
    "wheel",
    (e) => {
      const tSec = (performance.now() - startTime) * 0.001;
      if (tSec - lastWheelAt < 0.18 || Math.abs(e.deltaY) < 4) return;
      lastWheelAt = tSec;
      triggerClick(EX, EY, e.deltaY > 0 ? 1 : -1);
    },
    { passive: true }
  );

  canvas.addEventListener("keydown", (e) => {
    if (e.key === "Enter" || e.key === " " || e.key === "ArrowRight") {
      e.preventDefault();
      triggerClick(EX, EY, 1);
    } else if (e.key === "ArrowLeft" || e.key === "Backspace") {
      e.preventDefault();
      triggerClick(EX, EY, -1);
    }
  });

  window.addEventListener(
    "pointermove",
    (e) => {
      if (e.pointerType === "touch") return;
      onCursorMove(e.clientX, e.clientY);
    },
    { passive: true }
  );

  // Fallback for desktop wallpaper hosts (e.g., Lively Wallpaper) injecting mousemove only
  window.addEventListener(
    "mousemove",
    (e) => {
      onCursorMove(e.clientX, e.clientY);
    },
    { passive: true }
  );

  window.addEventListener("resize", refreshRect, { passive: true });

  document.addEventListener("pointerleave", () => {
    targetCursX = EX;
    targetCursY = EY;
    pointerInside = false;
    if (reducedMotion.matches) scheduleStaticRender();
  });

  document.addEventListener("visibilitychange", () => {
    if (document.hidden) {
      if (rafId) {
        window.cancelAnimationFrame(rafId);
        rafId = 0;
      }
    } else {
      refreshRect();
      lastNow = performance.now();
      scheduleStaticRender();
    }
  });

  function render(now) {
    rafId = 0;
    if (document.hidden) return;

    const motionOff = reducedMotion.matches;
    const dt = computeFrameDt(now, lastNow);
    lastNow = now;
    const t = (now - startTime) * 0.001;

    hoverBlend = motionOff
      ? pointerInside
        ? 1
        : 0
      : damp(hoverBlend, pointerInside ? 1 : 0, 18, dt);
    const isHumanStage = STAGES[stageIndex].mode === "human";
    crimsonBlend = 1;
    glitchTime = motionOff ? 0 : Math.max(0, glitchTime - dt);

    if (!motionOff && t >= nextSaccadeAt) {
      const sRng = Math.sin(t * 173.1);
      const sRng2 = Math.cos(t * 211.7);
      saccadeX = pointerInside ? sRng * 0.01 : sRng * 0.025;
      saccadeY = pointerInside ? sRng2 * 0.008 : sRng2 * 0.018;
      nextSaccadeAt = t + 1.1 + Math.abs(sRng) * 1.9;
    }

    const rawGaze = computeGazeAngles(
      (targetCursX - EX) / WIDTH,
      (targetCursY - EY) / TOP
    );
    if (motionOff) {
      gazeX = rawGaze.yaw;
      gazeY = rawGaze.pitch;
      recoilXSpring.pos = 0;
      recoilYSpring.pos = 0;
      zoomSpring.pos = 1;
      lidSpring.pos = 0.96 + hoverBlend * 0.08;
      tearSwaySpring.pos = 0;
      blinkState.elapsed = -1;
      blinkState.remaining = 0;
      surgeLevel = 0;
    } else {
      if (autoEvolveSec > 0 && t >= nextAutoAt) {
        triggerClick(EX, EY, 1);
      }
      // Snappy ~28 lambda exponential damping tracks mouse immediately across 60Hz-144Hz+ displays
      gazeX = damp(gazeX, rawGaze.yaw + saccadeX, 28, dt);
      gazeY = damp(gazeY, rawGaze.pitch + saccadeY, 28, dt);
      stepSpring(recoilXSpring, 0, 420, 28, dt);
      stepSpring(recoilYSpring, 0, 420, 28, dt);
      stepSpring(zoomSpring, 1 + hoverBlend * 0.04, 360, 28, dt);
      stepSpring(lidSpring, 0.96 + hoverBlend * 0.1, 340, 28, dt);
      stepSpring(tearSwaySpring, 0, 56, 6, dt);
      tearJolt = damp(tearJolt, 0, 6, dt);
      surgeLevel = damp(surgeLevel, 0, 1.35, dt);
      for (let ti = 0; ti < tearStates.length; ti += 1) {
        stepTear(tearStates[ti], dt, tearJolt);
      }

      const wasBlinkActive = blinkState.elapsed >= 0;
      stepBlinkState(blinkState, t, dt, Math.random());
      if (!wasBlinkActive && blinkState.elapsed >= 0 && jutsuState.elapsed < 0) {
        triggerJutsu(jutsuState, STAGES[stageIndex].mode, false, Math.random());
      }
      stepJutsuState(jutsuState, dt);
    }

    const jf = motionOff ? evalJutsuFrame(null) : evalJutsuFrame(jutsuState);
    if (!motionOff) {
      if (jf.surge > 0.01) surgeLevel = Math.max(surgeLevel, jf.surge);
      if (jf.amaterasuFlare > 0.55) {
        tearJolt = Math.max(tearJolt, jf.amaterasuFlare * 0.9);
      }
      spinVel = damp(
        spinVel,
        0.72 + hoverBlend * 2.4 + surgeLevel * 3.8 + jf.spinBoost,
        5.5,
        dt
      );
      // Positive spin turns all Sharingans clockwise (to the right) with each tomoe ball leading
      spinAngle += dt * spinVel;
    }

    const blinkClosure = Math.max(evalBlinkClosure(blinkState.elapsed), jf.closure);
    if (!motionOff && blinkClosure > 0.72) {
      tearJolt = Math.max(tearJolt, (blinkClosure - 0.72) * 1.6);
    }
    const op =
      clamp(lidSpring.pos + jf.amaterasuFlare * 0.1, 0.04, 1.24) *
      Math.max(0.02, 1 - 0.98 * blinkClosure);

    const er = ER * (zoomSpring.pos + jf.zoomBoost);
    const hw = HW * (zoomSpring.pos + jf.zoomBoost);
    const ex =
      EX + recoilXSpring.pos + (motionOff ? 0 : 2.0 * Math.sin(t * 0.9));
    const ey =
      EY + recoilYSpring.pos + (motionOff ? 0 : 1.6 * Math.cos(t * 1.15));
    const gAmt = glitchTime > 0 ? glitchTime / 0.2 : 0;

    const yaw =
      gazeX +
      (motionOff ? 0 : 0.011 * Math.sin(t * 3.7) + 0.004 * Math.sin(t * 11.3));
    const pitch =
      gazeY +
      (motionOff ? 0 : 0.008 * Math.cos(t * 4.3) + 0.003 * Math.sin(t * 9.7));

    const beatCycle = (t * (1.06 + hoverBlend * 0.32 + surgeLevel * 0.95)) % 1;
    const dBeat1 = (beatCycle - 0.08) / 0.055;
    const dBeat2 = (beatCycle - 0.28) / 0.07;
    const hb = (fastExpNeg(dBeat1 * dBeat1) + 0.62 * fastExpNeg(dBeat2 * dBeat2)) * crimsonBlend;
    const dr =
      (0.1 + hoverBlend * 0.08) * (1 - crimsonBlend) +
      Math.min(1.0, 0.42 + hoverBlend * 0.28 + surgeLevel * 0.56) * crimsonBlend;

    const near = clamp(1.1 - Math.hypot(targetCursX - EX, targetCursY - EY) / er, 0, 1);
    const hippus = motionOff ? 0 : 0.018 * Math.sin(t * 2.1) + 0.009 * Math.sin(t * 4.7);
    let pr = 0.35 + hippus - 0.1 * near + 0.045 * hb;
    for (let i = 0; i < clicks.length; i += 1) {
      const tc = clicks[i].t;
      pr += 0.18 * bump(t, tc + 0.22, 0.2);
      pr -= 0.06 * bump(t, tc + 0.04, 0.04);
    }
    pr = clamp(pr, 0.2, 0.72);

    const cyw = Math.cos(yaw);
    const syw = Math.sin(yaw);
    const cpt = Math.cos(pitch);
    const spt = Math.sin(pitch);
    const irR = 0.435 + hoverBlend * 0.03;
    const stage = STAGES[stageIndex];

    for (let c = 0; c < COLS; c += 1) {
      const px = (c + 0.5) * CELL_W;
      const lid = lidAtX(px, ex, ey, er, hw, op, pitch);
      colXn[c] = lid.xn;
      colInX[c] = lid.inX ? 1 : 0;
      colUpY[c] = lid.upY;
      colLoY[c] = lid.loY;
      colMidY[c] = lid.midY;
      const x2 = 1 - lid.xn * lid.xn;
      colAm[c] = lid.inX ? Math.pow(clamp(x2, 0, 1), 0.45) : 0;
      colCarX[c] = sm((-lid.xn - 0.77) / 0.1);
      const dSp = (lid.xn + 0.14) / 0.58;
      colSp[c] = fastExpNeg(dSp * dSp);
      colSlEdge[c] = 0.48 + 0.52 * Math.pow(Math.max(0, x2), 0.38);
    }

    if (
      Math.abs(op - lastLashOp) > 0.004 ||
      Math.abs(pitch - lastLashPitch) > 0.004 ||
      Math.abs(ex - lastLashEx) > 0.35 ||
      Math.abs(ey - lastLashEy) > 0.35
    ) {
      lastLashOp = op;
      lastLashPitch = pitch;
      lastLashEx = ex;
      lastLashEy = ey;
      lashGrid.fill(0);
      if (op >= 0.06) {
        const kop = 0.55 + 0.45 * Math.min(op, 1.1);
        for (let set = 0; set < 2; set += 1) {
          const isUp = set === 0;
          const arr = isUp ? lashes.up : lashes.lo;
          const gain = isUp ? 1.0 : 0.78;
          for (let i = 0; i < arr.length; i += 1) {
            const [xn, lnRaw] = arr[i];
            const x0 = ex + xn * hw;
            const lid = lidAtX(x0, ex, ey, er, hw, op, pitch);
            const y0 = isUp ? lid.upY : lid.loY;
            const ln = lnRaw * kop;
            const fan = isUp ? xn * 0.62 + 0.14 : xn * 0.55 + 0.08;
            const rStart = clamp(
              Math.floor((isUp ? y0 - ln : y0 - 2) / CELL_H),
              0,
              ROWS - 1
            );
            const rEnd = clamp(
              Math.ceil((isUp ? y0 + 2 : y0 + ln) / CELL_H),
              0,
              ROWS - 1
            );
            for (let r = rStart; r <= rEnd; r += 1) {
              const py = (r + 0.5) * CELL_H;
              const dy = isUp ? y0 - py : py - y0;
              if (dy < -2 || dy > ln) continue;
              const f = clamp(dy / Math.max(ln, 1), 0, 1);
              const lcx = x0 + fan * ln * f * POW_030_LUT[(f * 255) | 0];
              const lw = Math.max(0.85, isUp ? 2.9 - 2.0 * f : 2.1 - 1.4 * f);
              const c0 = clamp(Math.floor((lcx - lw * 2.2) / CELL_W), 0, COLS - 1);
              const c1 = clamp(Math.ceil((lcx + lw * 2.2) / CELL_W), 0, COLS - 1);
              for (let c = c0; c <= c1; c += 1) {
                const px = (c + 0.5) * CELL_W;
                const dx = (px - lcx) / lw;
                const m = fastExpNeg(dx * dx) * (1 - 0.7 * f * f) * gain;
                const idx = r * COLS + c;
                if (m > lashGrid[idx]) lashGrid[idx] = m;
              }
            }
          }
        }
      }
    }

    for (let i = 0; i < tearStates.length; i += 1) {
      const tx0 = ex + tearStates[i].lxn * hw;
      tearBaseX[i] = tx0;
      tearBaseY[i] = lidAtX(tx0, ex, ey, er, hw, op, pitch).loY + 0.6;
    }
    const hasSideBleed = jf.sideBleed > 0.01 && jf.sideFade > 0.01;
    if (hasSideBleed) {
      for (let si = 0; si < 2; si += 1) {
        const sx0 = ex + (si === 0 ? -0.74 : 0.74) * hw;
        sideBaseX[si] = sx0;
        sideBaseY[si] = lidAtX(sx0, ex, ey, er, hw, op, pitch).loY + 0.5;
      }
    }

    const doTears = crimsonBlend > 0.02;
    const invEr = 1 / er;
    const invIrR = 1 / irR;
    const lights = computeCorneaLights(ex, ey, er, yaw, pitch);
    const invHl1Rx = 1 / (22.5 * lights.scaleX);
    const invHl1Ry = 1 / (12.5 * lights.scaleY);
    const invHl2Rx = 1 / (6.8 * lights.scaleX);
    const invHl2Ry = 1 / (5.8 * lights.scaleY);
    const causticCx = 0.34 - syw * 0.38;
    const causticCy = 0.38 - spt * 0.34;
    const cursorRefX = ex + syw * er * 0.32 + er * 0.14 + (targetCursX - EX) * 0.14;
    const cursorRefY = ey + spt * er * 0.28 - er * 0.14 + (targetCursY - EY) * 0.14;
    const isMS =
      stage.mode === "itachi" ||
      stage.mode === "obito" ||
      stage.mode === "sasuke" ||
      stage.mode === "shisui" ||
      stage.mode === "madara" ||
      stage.mode === "indra" ||
      stage.mode === "izuna";
    const pEdgeTarget =
      stage.mode === "itachi"
        ? 0.145
        : stage.mode === "obito"
          ? 0.165
          : stage.mode === "indra"
            ? 0.085
            : stage.mode === "sasuke"
            ? 0.155
            : stage.mode === "izuna"
              ? 0.09
              : stage.mode === "shisui"
                ? 0.205
                : stage.mode === "madara"
                  ? 0.175
                  : Math.min(pr, stage.mode === "base" ? pr : 0.26) + 0.03;
    const pEdgeWeight = isMS ? 0.75 : 1.0;
    const pEdgeInvW = isMS ? 1 / 0.03 : 1 / 0.044;
    const lmbStart =
      stage.mode === "sasuke" ||
      stage.mode === "madara" ||
      stage.mode === "indra" ||
      stage.mode === "izuna"
        ? 0.93
        : isMS
          ? 0.84
          : 0.72;
    const twoPiInv = 1 / (Math.PI * 2);
    const irisPx = { ix: 0, iy: 0, rn: 0, fix: 0, fiy: 0, fRn: 0 };
    updateSpinTrig(spinTrig, spinAngle);
    while (clicks.length && t - clicks[0].t >= 0.85) clicks.shift();
    const hasRip = clicks.length > 0;
    if (hasRip) {
      for (let i = 0; i < 128; i += 1) {
        const rnSample = (i / 127) * 1.25;
        let sum = 0;
        for (let k = 0; k < clicks.length; k += 1) {
          const ag = t - clicks[k].t;
          if (ag >= 0 && ag < 0.85) {
            const dRp = (rnSample - ag * 1.9) / 0.09;
            sum += fastExpNeg(dRp * dRp) * (1 - ag / 0.85);
          }
        }
        ripLut[i] = sum;
      }
    }

    pixels32.fill(ALPHA_MASK);

    for (let r = 0; r < ROWS; r += 1) {
      const py = (r + 0.5) * CELL_H;
      const baseY = r * CELL_H;
      const edgeY = edgeYRow[r];
      const rowOffset = r * COLS;
      const checkTearsRow = doTears && py > EY - 40;

      for (let c = 0; c < COLS; c += 1) {
        const idx = rowOffset + c;
        const sock = sockGrid[idx];

        const inX = colInX[c];
        const upY = colUpY[c];
        const loY = colLoY[c];
        const dUp = py - upY;
        const dLo = loY - py;
        const openM = inX ? sm(Math.min(dUp, dLo) / 4.5) : 0;

        if (sock <= 0.005 && openM <= 0.005 && !checkTearsRow && lashGrid[idx] <= 0.01) {
          continue;
        }

        const px = (c + 0.5) * CELL_W;
        const xn = colXn[c];
        const midY = colMidY[c];
        const am = colAm[c];

        const ud = upY - py;
        const ld = py - loY;
        let sr = 0;
        let sg = 0;
        let sb = 0;

        if (sock > 0.005) {
          const dUb = (ud - 24) / 23;
          const dUf = (ud - 52) / 11;
          const dBr = (ud - 91) / 34;
          const dLb = (ld - 26) / 24;
          const dLt = (ld - 60) / 14;
          const ub = fastExpNeg(dUb * dUb) * am;
          const uf = fastExpNeg(dUf * dUf) * am;
          const br = fastExpNeg(dBr * dBr) * am;
          const lb = fastExpNeg(dLb * dLb) * am;
          const lt = fastExpNeg(dLt * dLt) * am;
          const dCrease = Math.min(Math.abs(dUp), Math.abs(dLo)) / 6.8;
          let sk =
            (0.072 + 0.26 * ub + 0.16 * br + 0.25 * lb) *
            sock *
            (0.74 + 0.52 * skin.fbm[idx]) *
            (1 - 0.65 * uf) *
            (1 - 0.48 * lt) *
            (1 - 0.8 * fastExpNeg(dCrease * dCrease));
          const dBnc = Math.max(0, Math.max(ud, ld)) / 70;
          const bnc = fastExpNeg(dBnc * dBnc) * am * (0.28 + 0.55 * dr);

          sr = sk * (0.94 + 0.65 * bnc);
          sg = sk * (0.72 - 0.18 * bnc);
          sb = sk * (0.76 - 0.22 * bnc);

          const dWl = (ld - 3.2) / 3.2;
          const wlGain = fastExpNeg(dWl * dWl) * am * (0.34 + 0.45 * op) * (1 - openM);
          const dUwl = (ud - 2.6) / 2.6;
          const uwlGain = fastExpNeg(dUwl * dUwl) * am * 0.35 * (1 - openM);
          sr += (wlGain * 1.18 + uwlGain * 0.92);
          sg += (wlGain * 0.26 + uwlGain * 0.44);
          sb += (wlGain * 0.28 + uwlGain * 0.46);

          const cv = skin.cracks[idx] * sock * (0.2 + 0.38 * dr) * crimsonBlend;
          if (cv > 0.005) {
            sr = sr * (1 - 0.52 * cv) + cv * 0.26;
            sg *= 1 - 0.52 * cv;
            sb *= 1 - 0.52 * cv;
          }

          const sv = skin.stitch[idx] * 0.52 * sock * crimsonBlend;
          if (sv > 0.005) {
            sr += sv * 0.82;
            sg += sv * 0.5;
            sb += sv * 0.54;
          }
        }

        let erCol = 0;
        let egCol = 0;
        let ebCol = 0;
        let inIrisVal = 0;
        let veinVal = 0;

        if (openM > 0.01) {
          let sx = (px - ex) * invEr;
          let sy = (py - ey) * invEr;
          if (jf.kamuiWarp > 0.01) {
            const rw = Math.hypot(sx, sy);
            const wFall = 1 - sm(rw / 1.05);
            const wAng = jf.kamuiWarp * 1.45 * wFall * wFall;
            const wc = Math.cos(wAng);
            const ws = Math.sin(wAng);
            const pinch = 1 + 0.16 * jf.kamuiWarp * wFall;
            const wsx = sx * wc - sy * ws;
            const wsy = sx * ws + sy * wc;
            sx = wsx * pinch;
            sy = wsy * pinch;
          }
          const sz = Math.sqrt(Math.max(1 - Math.min(sx * sx + sy * sy, 0.985), 0.015));
          const lx = cyw * sx - syw * sz;
          const tz1 = syw * sx + cyw * sz;
          const ly = cpt * sy - spt * tz1;
          const lz = spt * sy + cpt * tz1;
          const front = lz > 0 ? 1 : 0;

          computeIrisParallax(lx, ly, sx, sy, invIrR, irisPx);
          const { ix, iy, rn, fix, fiy, fRn } = irisPx;
          inIrisVal = (1 - sm((rn - 0.97) / 0.052)) * front;

          const lsx = sx * 0.76 + lx * 0.24;
          const lsy = sy * 0.76 + ly * 0.24;
          const lsz = sz * 0.76 + lz * 0.24;
          const dotL = clamp(-0.48 * lsx - 0.44 * lsy + 0.76 * lsz, 0, 1);
          const rimRaw = clamp(0.45 * lsx + 0.35 * lsy + 0.35 * lsz, 0, 1);
          const rimL = rimRaw * rimRaw;
          const dotPow = POW_085_LUT[(dotL * 255) | 0];
          const scleraDetail = 1 + 0.11 * (skin.fbm[idx] - 0.5);
          const sl =
            (0.36 + 0.62 * dotPow + 0.18 * rimL) *
            (0.66 + 0.34 * sz) *
            colSlEdge[c] *
            scleraDetail;

          const vu = clamp((lx * 0.92 + 1) * 0.5 * (veins.size - 1), 0, veins.size - 1);
          const vv = clamp((ly * 0.92 + 1) * 0.5 * (veins.size - 1), 0, veins.size - 1);
          const vr = sm((Math.sqrt(lx * lx + ly * ly) - (0.6 - 0.24 * dr)) / 0.18);
          veinVal =
            sampleBilinear(veins.data, veins.size, veins.size, vu, vv, false) *
            front *
            (0.36 + 0.94 * dr) *
            vr;

          const cornerWarm = 0.08 * (1 - colSlEdge[c]) + 0.06 * colCarX[c];
          const wm = 1 - 0.1 * (1 - dotL) - cornerWarm - 0.16 * dr * (1 - sz);
          const dLao = (rn - 1.0) / 0.08;
          const lao = 1 - 0.64 * fastExpNeg(dLao * dLao);
          let scR = sl * (1.03 + 0.58 * veinVal) * lao;
          let scG = sl * wm * (0.98 - 0.86 * veinVal) * lao;
          let scB = sl * wm * (0.94 - 0.89 * veinVal) * lao;

          const car = colCarX[c] * (1 - sm(Math.abs(py - midY) / (46 * SCALE)));
          if (car > 0.005) {
            const ccScale = 0.48 + 0.52 * dotL;
            scR = scR * (1 - car) + 1.38 * ccScale * car;
            scG = scG * (1 - car) + 0.28 * ccScale * car;
            scB = scB * (1 - car) + 0.32 * ccScale * car;
          }

          let irRed = 0;
          let irGrn = 0;
          let irBlu = 0;
          if (inIrisVal > 0.01) {
            let theta = Math.atan2(iy, ix);
            if (theta < 0) theta += Math.PI * 2;
            const ixn = ix * invIrR;
            const iyn = iy * invIrR;
            const inPup = sampleSharinganMask(
              ixn,
              iyn,
              rn,
              theta,
              pr,
              stage,
              spinAngle,
              hoverBlend,
              spinTrig
            );
            if (inPup < 0.995) {
              const fixn = fix * invIrR;
              const fiyn = fiy * invIrR;
              let fTheta = Math.atan2(fiy, fix);
              if (fTheta < 0) fTheta += Math.PI * 2;
              const dPupSh = (fRn - (pr + 0.02)) / 0.1;
              const chamberAO = fastExpNeg(dPupSh * dPupSh) * Math.min(1, Math.abs(sx) + Math.abs(sy));
              let pEdge = 0;
              if (stage.mode !== "slit" && !(isHumanStage && hoverBlend > 0.35)) {
                const dPe = (rn - pEdgeTarget) * pEdgeInvW;
                pEdge =
                  fastExpNeg(dPe * dPe) *
                  pEdgeWeight *
                  (isHumanStage ? 1 - hoverBlend : 1);
              }
              const ur = clamp((fRn - pr) / Math.max(1 - pr, 0.08), 0, 1);
              const fy = ur * (iris.nr - 1);
              const fx = fTheta * twoPiInv * iris.nt;
              const fib = sampleBilinear(iris.fib, iris.nt, iris.nr, fx, fy, true);
              const coll = sampleBilinear(iris.coll, iris.nt, iris.nr, fx, fy, true);
              const cry = sampleBilinear(iris.crypt, iris.nt, iris.nr, fx, fy, true);
              const fur = sampleBilinear(iris.fur, iris.nt, iris.nr, fx, fy, true);

              const cst = clamp(0.7 + 0.88 * (fixn * 0.56 + fiyn * 0.58), 0.44, 1.66);
              const dCax = (fixn - causticCx) / 0.38;
              const dCay = (fiyn - causticCy) / 0.34;
              const caustic = fastExpNeg(dCax * dCax + dCay * dCay) * 0.38;
              const lmb = 1 - 0.88 * sm((rn - lmbStart) / 0.16);

              const rip = hasRip ? ripLut[clamp((rn * 101.6) | 0, 0, 127)] : 0;

              const hoverWave =
                hoverBlend > 0.05
                  ? hoverBlend * 0.14 * (0.5 + 0.5 * Math.sin(rn * 14 - t * 6.5))
                  : 0;

              const radialMicro = 0.12 * (skin.fbm[idx] - 0.5);
              let fire =
                0.24 +
                0.96 * fib +
                0.72 * fib * fib +
                0.78 * coll +
                caustic +
                hoverWave +
                radialMicro;
              fire *= (1 - 0.76 * cry) * (1 - 0.36 * fur) * lmb * cst;
              fire *=
                1 +
                0.35 * hb +
                hoverBlend * 0.22 +
                surgeLevel * 0.42 +
                jf.amaterasuFlare * 0.78 +
                gAmt * 0.35;
              fire += 1.08 * pEdge * (0.72 + 0.48 * hb + jf.amaterasuFlare * 0.85);
              fire += 0.75 * rip;
              const hot = clamp((fire - 0.9) * 0.72, 0, 1);

              const hRed = fire * 0.92 + coll * 0.12;
              const hGrn = fire * 0.54 + coll * 0.14;
              const hBlu = fire * 0.26 + coll * 0.04;

              const cRed = fire * 2.68;
              const cGrn =
                fire * (0.13 + 0.4 * hot + 0.22 * coll * cst + caustic * 0.28) +
                0.55 * rip;
              const cBlu = fire * (0.08 + 0.13 * hot) + 0.35 * rip;

              const keep = (1 - inPup) * (1 - 0.32 * chamberAO);
              irRed = (hRed + (cRed - hRed) * crimsonBlend) * keep;
              irGrn = (hGrn + (cGrn - hGrn) * crimsonBlend) * keep;
              irBlu = (hBlu + (cBlu - hBlu) * crimsonBlend) * keep;
            }
          }

          erCol = scR + (irRed - scR) * inIrisVal;
          egCol = scG + (irGrn - scG) * inIrisVal;
          ebCol = scB + (irBlu - scB) * inIrisVal;

          const uShU = clamp(1 - dUp / 56, 0, 1);
          const uShL = clamp(1 - dLo / 20, 0, 1);
          const shU = 1 - 0.78 * POW_155_LUT[(uShU * 255) | 0];
          const shL = 1 - 0.36 * POW_155_LUT[(uShL * 255) | 0];
          const sh = shU * shL;
          erCol *= sh;
          egCol *= sh;
          ebCol *= sh;

          const hx0 = px - lights.hl1X;
          const hy0 = py - lights.hl1Y;
          const rHx = (hx0 * 0.85 - hy0 * 0.53) * invHl1Rx;
          const rHy = (hx0 * 0.53 + hy0 * 0.85) * invHl1Ry;
          const domeFade = sm((sz - 0.16) / 0.6);
          const hl1 = fastExpNeg((rHx * rHx + rHy * rHy) * 1.12);
          const dHl2x = (px - lights.hl2X) * invHl2Rx;
          const dHl2y = (py - lights.hl2Y) * invHl2Ry;
          const hl2 = fastExpNeg((dHl2x * dHl2x + dHl2y * dHl2y) * 1.05);
          const dMen = (dLo - 2.8) / 2.3;
          const meniscus =
            fastExpNeg(dMen * dMen) *
            (0.34 + 0.66 * colSlEdge[c]) *
            (0.46 + 0.24 * Math.sin(px * 0.14 + yaw * 4));
          const dUpMen = (dUp - 2.4) / 2.0;
          const upMeniscus = fastExpNeg(dUpMen * dUpMen) * (0.28 + 0.5 * colSlEdge[c]);
          const hcx = px - cursorRefX;
          const hcy = py - cursorRefY;
          const hc =
            fastExpNeg((hcx * hcx + hcy * hcy) / 36) *
            (0.18 + 0.38 * hoverBlend);

          const hls =
            (hl1 * 1.62 + hl2 * 0.88 + hc) * shU * domeFade +
            (meniscus * 0.58 * shL + upMeniscus * 0.32);
          const hSoft = clamp(hls * 0.38, 0, 0.72);
          const hAtten = 1 - hSoft * 0.45;
          erCol = erCol * hAtten + hls * 0.96;
          egCol = egCol * hAtten + hls * 0.98;
          ebCol = ebCol * hAtten + hls * 1.03;

          const dCgx = px - (ex - hw * 0.86);
          const dCgy = py - midY;
          const cg =
            fastExpNeg((dCgx * dCgx + dCgy * dCgy) / 30) *
            sh *
            (0.82 + 0.18 * (1 - Math.abs(yaw)));
          erCol += cg * 1.05;
          egCol += cg * 0.84;
          ebCol += cg * 0.86;
        }

        let rr = sr + (erCol - sr) * openM;
        let gg = sg + (egCol - sg) * openM;
        let bb = sb + (ebCol - sb) * openM;

        const la = lashGrid[idx] * (1 - openM * 0.85);
        if (la > 0.01) {
          rr = rr * (1 - 0.92 * la) + la * 0.114;
          gg = gg * (1 - 0.92 * la) + la * 0.043;
          bb = bb * (1 - 0.92 * la) + la * 0.046;
        }

        let tearVal = 0;
        let tearSpec = 0;
        let tearScatter = 0;
        let tearRimShadow = 0;
        if (checkTearsRow) {
          if (inX) {
            const dxDuct = (xn + 0.72) * 4.1667;
            const ductPocket = fastExpNeg(dxDuct * dxDuct) * 0.55;
            const dPl = (py - loY - 2.0) / (4.4 + ductPocket * 4.0);
            const pl = fastExpNeg(dPl * dPl) * (colSp[c] * 0.75 + ductPocket) * 0.85;
            if (pl > tearVal) tearVal = pl * (0.72 + 0.28 * Math.sin(xn * 18));
            const dSpl = (py - loY - 1.0) / 1.4;
            const spl = fastExpNeg(dSpl * dSpl) * (colSp[c] * 0.45 + ductPocket * 0.35);
            if (spl > tearSpec) tearSpec = spl;
          }
          for (let ti = 0; ti < tearStates.length; ti += 1) {
            const trState = tearStates[ti];
            const x0 = tearBaseX[ti];
            const y0 = tearBaseY[ti];
            const sc = trState.sc;
            const dy = py - y0;

            if (trState.phase === "pool") {
              const poolFill = sm(trState.pool);
              const pRadX = (4.8 + 7.2 * poolFill) * sc;
              const pRadY = (2.8 + 4.4 * poolFill) * sc;
              if (Math.abs(px - x0) <= pRadX * 1.3 && Math.abs(dy) <= pRadY * 1.4) {
                const pxn = (px - x0) / pRadX;
                const pyn = dy / pRadY;
                const dp = Math.sqrt(pxn * pxn + pyn * pyn);
                const pv = sm(1 - (dp - 0.35) / 0.65) * poolFill * 0.92;
                if (pv > tearVal) tearVal = pv;
                if (dp < 1.15 && dy > 0 && pv * 0.45 > tearScatter) {
                  tearScatter = pv * 0.45 * clamp(dy / pRadY, 0, 1);
                }
                const dPsx = (px - (x0 - pRadX * 0.26)) / (2.0 * sc);
                const dPsy = (py - (y0 - pRadY * 0.12)) / (1.5 * sc);
                const pSpec = fastExpNeg(dPsx * dPsx + dPsy * dPsy) * poolFill * 0.85;
                if (pSpec > tearSpec) tearSpec = pSpec;
              }
              continue;
            }

            const ln = trState.len;
            const trailAlpha = trState.trailFade;
            if (trailAlpha > 0.02 && dy >= -2 && dy <= ln) {
              const cxl = tearPathX(
                x0,
                dy,
                trState.camp,
                trState.cfreq,
                trState.ph,
                tearSwaySpring.pos,
                trState.route
              );
              const fr = clamp(dy / Math.max(ln, 1), 0, 1);
              // Drains from upper rim downward during fall while pinching near the droplet neck
              const drainFade =
                trState.phase === "fall"
                  ? clamp(trailAlpha * 1.45 - (1 - fr) * 0.65, 0, 1)
                  : 1;
              if (drainFade > 0.02) {
                const bWave =
                  0.5 + 0.5 * Math.sin(dy * 0.13 - trState.age * 2.1 + trState.ph);
                const bead = 0.42 * bWave * bWave * bWave;
                const tw =
                  (3.6 + 1.8 * (1 - fr) * (1 - fr) + 3.8 * bead) *
                  sc *
                  (0.48 + 0.52 * drainFade);
                if (Math.abs(px - cxl) < tw * 2.4) {
                  const distNorm = Math.abs(px - cxl) / tw;
                  const tr =
                    fastExpNeg(distNorm * distNorm) *
                    (0.72 + 0.34 * fr + 0.24 * bead) *
                    drainFade *
                    (1 - 0.22 * sm((py - (TOP - 80)) / 60));
                  if (tr > tearVal) tearVal = tr;
                  const sctT = tr * (0.34 + 0.38 * clamp((px - cxl) / tw, 0, 1));
                  if (sctT > tearScatter) tearScatter = sctT;
                  const dSpt = (px - (cxl - tw * 0.28)) / 2.2;
                  const spt2 = fastExpNeg(dSpt * dSpt) * (0.32 + 0.38 * bead) * drainFade;
                  if (spt2 > tearSpec) tearSpec = spt2;
                }
              }
            }

            const dropY = trState.dropY;
            const stretch =
              trState.phase === "fall"
                ? 1 + clamp(trState.dropVel / 290, 0, 0.68)
                : 1 + clamp(dropY / Math.max(trState.maxLen, 1), 0, 1) * 0.16;
            const hy = y0 + dropY;
            const ry = 17.5 * sc * stretch;
            if (Math.abs(py - hy) < ry * 1.35) {
              const hx =
                tearPathX(
                  x0,
                  dropY,
                  trState.camp,
                  trState.cfreq,
                  trState.ph,
                  tearSwaySpring.pos,
                  trState.route
                );
              // Asymmetric pendant teardrop contour: tapered upper neck (~25%), full belly (~68%)
              const relY = clamp((py - (hy - ry)) / (2 * ry), 0, 1);
              const bulbShape = Math.sin(0.5 * (relY + Math.sqrt(relY)) * Math.PI);
              const rx =
                ((3.2 + 10.2 * bulbShape) * sc) / Math.sqrt(stretch);
              const dxDrop = (px - hx) / rx;
              const dyDrop = (py - hy) / ry;
              const dh = Math.sqrt(dxDrop * dxDrop + dyDrop * dyDrop);
              if (dh < 1.32) {
                const headV = sm(1 - (dh - 0.58) / 0.42) * 1.15;
                if (headV > tearVal) tearVal = headV;
                // Subsurface ruby refraction glow inside lower-right bulge
                const subGlow =
                  clamp(dxDrop * 0.45 + dyDrop * 0.72 + 0.28, 0, 1) *
                  sm(1 - dh / 1.04) *
                  0.95;
                if (subGlow > tearScatter) tearScatter = subGlow;
                // Cast skin shadow beneath/right of bulging drop
                const dShX = (px - (hx + rx * 0.24)) / (rx * 1.12);
                const dShY = (py - (hy + ry * 0.22)) / (ry * 1.05);
                const shDist = Math.sqrt(dShX * dShX + dShY * dShY);
                const rim =
                  shDist >= 0.72
                    ? fastExpNeg(((shDist - 1.02) * 4.1667) * ((shDist - 1.02) * 4.1667)) * 0.62
                    : 0;
                if (rim > tearRimShadow) tearRimShadow = rim;
                // Crisp wet meniscus highlight spanning >= 0.8 cell width so glints never vanish between cols
                const dSx = (px - (hx - rx * 0.24)) / (3.3 * sc);
                const dSy = (py - (hy - ry * 0.04)) / (3.8 * sc);
                const headS = fastExpNeg(dSx * dSx + dSy * dSy) * 1.12;
                if (headS > tearSpec) tearSpec = headS;
              }
            }
          }
          if (hasSideBleed) {
            const sLen = 195 * jf.sideBleed;
            for (let si = 0; si < 2; si += 1) {
              const bx = sideBaseX[si];
              const dyS = py - sideBaseY[si];
              if (dyS < -2 || dyS > sLen + 14) continue;
              const route = si === 0 ? 0 : 3;
              const camp = si === 0 ? 7.5 : -7.5;
              const sxLine = tearPathX(bx, dyS, camp, 0.023, si * 1.4, tearSwaySpring.pos, route);
              const frS = clamp(dyS / Math.max(sLen, 1), 0, 1);
              const wLine = (4.2 - 1.4 * frS + 2.6 * sm((frS - 0.82) / 0.18)) * jf.sideFade;
              if (Math.abs(px - sxLine) < wLine * 2.3) {
                const dn = Math.abs(px - sxLine) / Math.max(wLine, 0.5);
                const sv = fastExpNeg(dn * dn) * (0.88 + 0.22 * frS) * jf.sideFade;
                if (sv > tearVal) tearVal = sv;
                const ss = sv * 0.52;
                if (ss > tearScatter) tearScatter = ss;
                const dspx = (px - (sxLine - wLine * 0.25)) / 1.8;
                const spLine = fastExpNeg(dspx * dspx) * 0.55 * jf.sideFade;
                if (spLine > tearSpec) tearSpec = spLine;
              }
            }
          }
        }

        if (tearVal > 0.02 || tearRimShadow > 0.02) {
          tearVal *= crimsonBlend;
          tearSpec *= crimsonBlend;
          tearScatter *= crimsonBlend;
          tearRimShadow *= crimsonBlend;
          const tm = clamp(tearVal, 0, 1);
          const contactDark = 1 - clamp(tearRimShadow, 0, 0.7);
          // Rich venous dark core + glowing crimson subsurface refraction
          const coreAbsorb = 0.56 + 0.44 * (1 - tm * 0.54);
          const rubyGlow = clamp(tearScatter, 0, 1);
          const baseScale = contactDark * (1 - tm * 0.98);
          rr =
            rr * baseScale +
            tearVal * (1.38 * coreAbsorb + 0.64 * rubyGlow) +
            tearSpec * 1.15;
          gg =
            gg * baseScale +
            tearVal * (0.03 * coreAbsorb + 0.075 * rubyGlow) +
            tearSpec * 0.88;
          bb =
            bb * baseScale +
            tearVal * (0.038 * coreAbsorb + 0.05 * rubyGlow) +
            tearSpec * 0.92;
        }

        const fade = edgeXCol[c] * edgeY;
        const lr = rr * fade - 0.022;
        const lg = gg * fade - 0.022;
        const lb = bb * fade - 0.022;
        if (lr <= 0 && lg <= 0 && lb <= 0) continue;

        const cr0 = lr > 0 ? lr : 0;
        const cg0 = lg > 0 ? lg : 0;
        const cb0 = lb > 0 ? lb : 0;
        const lum = cr0 * 0.3 + cg0 * 0.59 + cb0 * 0.11;
        if (lum < 0.015) continue;

        let mat = 1;
        if (openM > 0.35) {
          mat = 2;
          if (veinVal > 0.36) mat = 3;
          if (inIrisVal > 0.32) mat = 4;
        }
        if (la > 0.25) mat = 5;
        if (tearVal > 0.18) mat = 3;

        const v = 1 - fastExpNeg(1.3 * lum);
        const maxIdx = materialMaxIdx[mat];
        const vLut = LEVEL_POW_LUT[clamp((v * 255) | 0, 0, 255)];
        const dScale = v < 0.0555 ? v * 18 : 1;
        const lvl = clamp(
          (vLut * maxIdx + (dither[idx] - 0.5) * 0.95 * dScale + 0.5) | 0,
          0,
          maxIdx
        );
        const mask = materialMasks[mat][lvl];
        if (!mask) continue;

        const mx = cr0 > cg0 ? (cr0 > cb0 ? cr0 : cb0) : cg0 > cb0 ? cg0 : cb0;
        const invMx = 1 / (mx > 1e-4 ? mx : 1e-4);
        const scaleCol = (0.45 + 0.8 * v) * 255 * BRIGHTNESS;
        const cr = SAT_LUT[clamp((cr0 * invMx * 255) | 0, 0, 255)] * scaleCol;
        const cg = SAT_LUT[clamp((cg0 * invMx * 255) | 0, 0, 255)] * scaleCol;
        const cb = SAT_LUT[clamp((cb0 * invMx * 255) | 0, 0, 255)] * scaleCol;

        const baseX = c * CELL_W;
        const glowR = cr * 0.04;
        const glowG = cg * 0.04;
        const glowB = cb * 0.04;

        if (LITTLE_ENDIAN) {
          const glowR8 = glowR > 255 ? 255 : glowR | 0;
          const glowG8 = glowG > 255 ? 255 : glowG | 0;
          const glowB8 = glowB > 255 ? 255 : glowB | 0;
          const glow32 = ALPHA_MASK | (glowB8 << 16) | (glowG8 << 8) | glowR8;
          const fullR8 = cr + glowR > 255 ? 255 : (cr + glowR) | 0;
          const fullG8 = cg + glowG > 255 ? 255 : (cg + glowG) | 0;
          const fullB8 = cb + glowB > 255 ? 255 : (cb + glowB) | 0;
          const full32 = ALPHA_MASK | (fullB8 << 16) | (fullG8 << 8) | fullR8;
          let pRow = baseY * WIDTH + baseX;
          for (let gy = 0; gy < CELL_H; gy += 1) {
            const mRow = gy * CELL_W;
            const mv0 = mask[mRow];
            if (mv0 === 0) {
              pixels32[pRow] = glow32;
            } else if (mv0 >= 0.996) {
              pixels32[pRow] = full32;
            } else {
              let r8 = (cr * mv0 + glowR) | 0;
              let g8 = (cg * mv0 + glowG) | 0;
              let b8 = (cb * mv0 + glowB) | 0;
              if (r8 > 255) r8 = 255;
              if (g8 > 255) g8 = 255;
              if (b8 > 255) b8 = 255;
              pixels32[pRow] = ALPHA_MASK | (b8 << 16) | (g8 << 8) | r8;
            }
            const mv1 = mask[mRow + 1];
            if (mv1 === 0) {
              pixels32[pRow + 1] = glow32;
            } else if (mv1 >= 0.996) {
              pixels32[pRow + 1] = full32;
            } else {
              let r8 = (cr * mv1 + glowR) | 0;
              let g8 = (cg * mv1 + glowG) | 0;
              let b8 = (cb * mv1 + glowB) | 0;
              if (r8 > 255) r8 = 255;
              if (g8 > 255) g8 = 255;
              if (b8 > 255) b8 = 255;
              pixels32[pRow + 1] = ALPHA_MASK | (b8 << 16) | (g8 << 8) | r8;
            }
            const mv2 = mask[mRow + 2];
            if (mv2 === 0) {
              pixels32[pRow + 2] = glow32;
            } else if (mv2 >= 0.996) {
              pixels32[pRow + 2] = full32;
            } else {
              let r8 = (cr * mv2 + glowR) | 0;
              let g8 = (cg * mv2 + glowG) | 0;
              let b8 = (cb * mv2 + glowB) | 0;
              if (r8 > 255) r8 = 255;
              if (g8 > 255) g8 = 255;
              if (b8 > 255) b8 = 255;
              pixels32[pRow + 2] = ALPHA_MASK | (b8 << 16) | (g8 << 8) | r8;
            }
            const mv3 = mask[mRow + 3];
            if (mv3 === 0) {
              pixels32[pRow + 3] = glow32;
            } else if (mv3 >= 0.996) {
              pixels32[pRow + 3] = full32;
            } else {
              let r8 = (cr * mv3 + glowR) | 0;
              let g8 = (cg * mv3 + glowG) | 0;
              let b8 = (cb * mv3 + glowB) | 0;
              if (r8 > 255) r8 = 255;
              if (g8 > 255) g8 = 255;
              if (b8 > 255) b8 = 255;
              pixels32[pRow + 3] = ALPHA_MASK | (b8 << 16) | (g8 << 8) | r8;
            }
            pRow += WIDTH;
          }
        } else {
          for (let gy = 0; gy < CELL_H; gy += 1) {
            let pIdx = ((baseY + gy) * WIDTH + baseX) * 4;
            const mRow = gy * CELL_W;
            for (let gx = 0; gx < CELL_W; gx += 1) {
              const mv = mask[mRow + gx];
              pixels[pIdx] = Math.min(255, cr * mv + glowR);
              pixels[pIdx + 1] = Math.min(255, cg * mv + glowG);
              pixels[pIdx + 2] = Math.min(255, cb * mv + glowB);
              pIdx += 4;
            }
          }
        }
      }
    }

    srcCtx.putImageData(imgData, 0, 0);

    ctx.globalCompositeOperation = "source-over";
    ctx.globalAlpha = 1;
    ctx.drawImage(srcCanvas, 0, 0);

    const bloomAmt = BLOOM * (0.3 + 0.7 * crimsonBlend);
    const bloomWideAmt = BLOOM_WIDE * (0.25 + 0.75 * crimsonBlend);

    if (bloomAmt > 0.01 || bloomWideAmt > 0.01) {
      bloomCtx.drawImage(srcCanvas, 0, 0, bloomCanvas.width, bloomCanvas.height);
      ctx.globalCompositeOperation = "lighter";
      if (bloomAmt > 0.01) {
        ctx.globalAlpha = bloomAmt * 0.75;
        ctx.drawImage(bloomCanvas, 0, 0, WIDTH, TOP);
      }
      if (bloomWideAmt > 0.01) {
        bloomWideCtx.drawImage(
          bloomCanvas,
          0,
          0,
          bloomWideCanvas.width,
          bloomWideCanvas.height
        );
        ctx.globalAlpha = bloomWideAmt;
        ctx.drawImage(bloomWideCanvas, 0, 0, WIDTH, TOP);
      }
    }

    ctx.globalCompositeOperation = "source-over";
    ctx.lineWidth = 2.5;
    for (let i = 0; i < clicks.length; i += 1) {
      const age = t - clicks[i].t;
      if (age >= 0 && age < 0.72) {
        const rx = clicks[i].x;
        const ry = clicks[i].y;
        const rings = [
          [0.0, "#ffeeee"],
          [0.08, "#eb2a36"],
        ];
        for (let r = 0; r < rings.length; r += 1) {
          const aa = age - rings[r][0];
          if (aa >= 0 && aa < 0.62) {
            const rd = 8 + 135 * Math.pow(aa, 0.72);
            ctx.globalAlpha = Math.pow(1 - aa / 0.62, 1.4) * 0.84;
            ctx.strokeStyle = rings[r][1];
            ctx.beginPath();
            ctx.arc(rx, ry, rd, 0, Math.PI * 2);
            ctx.stroke();
          }
        }
      }
    }
    ctx.globalAlpha = 1;
    if (!motionOff && !rafId) {
      rafId = window.requestAnimationFrame(render);
    }
  }

  updateAria();
  scheduleStaticRender();
}

if (typeof module !== "undefined" && module.exports) {
  module.exports = {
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
  };
}
