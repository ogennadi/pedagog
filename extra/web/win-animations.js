/* Win animations, for the game page (index.html) and the demo page (animations.html). Each
   animation draws into overlay layers, `under` (above the squares, below the pieces) and `over`
   (above the pieces), and returns handles with cancel(), pause() and a currentTime in ms (Web
   Animations, or a CanvasAnimation), so a run still going can be stopped and ?t= on the demo page
   can hold one frame. playWin() sets up the layers and the context for a finished game. */
import { Chess } from "cm-chess/src/Chess.js";

/* The centre of a square, as fractions of the board's width and height. */
export function squareCentre(square, orientation) {
  const file = square.charCodeAt(0) - 97;
  const rank = Number(square[1]) - 1;
  const x = orientation === "white" ? file : 7 - file;
  const y = orientation === "white" ? 7 - rank : rank;
  return { x: (x + 0.5) / 8, y: (y + 0.5) / 8 };
}

export function element(className, parent) {
  const el = document.createElement("div");
  el.className = className;
  parent.append(el);
  return el;
}

/* A seeded random generator (mulberry32), so every run shows the same show. */
function seededRandom(seed) {
  let state = seed;
  return () => {
    state = (state + 0x6D2B79F5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/* A canvas redrawn every frame by draw(ctx, size, seconds) until `duration` ms have passed (or
   for ever, with Infinity), with the same cancel / pause / currentTime as a Web Animation. draw
   must depend only on the time. `margin` (a share of the board) lets the canvas overhang the board
   on every side; draw still gets the board's size, with (0, 0) at the board's corner. */
class CanvasAnimation {
  constructor(parent, duration, draw, margin = 0) {
    this.canvas = document.createElement("canvas");
    if (margin) {
      this.canvas.style.position = "absolute";
      this.canvas.style.inset = `${-margin * 100}%`;
      this.canvas.style.width = this.canvas.style.height = `${(1 + 2 * margin) * 100}%`;
    }
    parent.append(this.canvas);
    this.duration = duration;
    this.draw = draw;
    this.margin = margin;
    this.start = performance.now();
    this.paused = false;
    this.time = 0;
    this.frame = requestAnimationFrame(() => this.tick());
  }
  tick() {
    if (this.paused) return;
    this.time = performance.now() - this.start;
    this.render();
    if (this.time < this.duration) this.frame = requestAnimationFrame(() => this.tick());
    else this.canvas.remove();
  }
  render() {
    const size = Math.round(this.canvas.clientWidth * devicePixelRatio);
    if (this.canvas.width !== size) { this.canvas.width = size; this.canvas.height = size; }
    const ctx = this.canvas.getContext("2d");
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, size, size);
    const board = size / (1 + 2 * this.margin);
    ctx.translate(this.margin * board, this.margin * board);
    this.draw(ctx, board, Math.min(this.time, this.duration) / 1000);
  }
  pause() { this.paused = true; cancelAnimationFrame(this.frame); }
  get endTime() { return this.duration; }
  get currentTime() { return this.time; }
  set currentTime(ms) { this.time = ms; this.start = performance.now() - ms; this.render(); }
  cancel() { cancelAnimationFrame(this.frame); this.canvas.remove(); }
}

/* Fireworks. Positions are in board widths, y downwards. Each spark slows by air drag and falls,
   which has a closed form, so any moment of the show can be drawn without stepping through it:
   pos(t) = p0 + (v + g/k down)(1 - e^-kt)/k - (g/k) t down. */
const GRAVITY = 0.3;
const SHELL_KINDS = ["peony", "peony", "ring", "twoTone", "willow"];

function sparkAt(spark, origin, t) {
  const fade = (1 - Math.exp(-spark.drag * t)) / spark.drag;
  const fall = GRAVITY / spark.drag;
  return {
    x: origin.x + spark.vx * fade,
    y: origin.y + (spark.vy + fall) * fade - fall * t,
  };
}

function makeShell(random, launch) {
  const kind = SHELL_KINDS[Math.floor(random() * SHELL_KINDS.length)];
  const hue = Math.floor(random() * 360);
  const hue2 = (hue + 120 + Math.floor(random() * 120)) % 360;
  const speed = 0.5 + random() * 0.25;
  const count = kind === "ring" ? 56 : 100;
  const sparks = Array.from({ length: count }, (_, i) => {
    const angle = kind === "ring" ? (i / count) * 2 * Math.PI : random() * 2 * Math.PI;
    const v = kind === "ring" ? speed : speed * (0.55 + 0.45 * Math.sqrt(random()));
    const willow = kind === "willow";
    return {
      vx: Math.cos(angle) * v,
      vy: Math.sin(angle) * v,
      drag: willow ? 1.1 : 1.7,
      life: (willow ? 2.8 : 1.5) + random() * 0.6,
      trail: willow ? 0.35 : 0.12,
      hue: willow ? 42 : kind === "twoTone" && i % 2 ? hue2 : hue,
      saturation: willow ? 70 : 100,
      twinkle: random(),
    };
  });
  const x0 = 0.15 + random() * 0.7;
  return {
    launch,
    rise: 0.9 + random() * 0.4,
    from: { x: x0, y: 1.02 },
    burst: { x: x0 + (random() - 0.5) * 0.15, y: 0.15 + random() * 0.3 },
    hue,
    sparks,
  };
}

/* About 10 s of launches, a few at a time, then a finale of eight. */
function makeShow(seed) {
  const random = seededRandom(seed);
  const launches = [];
  for (let t = 0.1; t < 9.2; t += 0.2 + random() * 0.4) launches.push(t);
  for (let i = 0; i < 8; i++) launches.push(9.4 + i * 0.1 + random() * 0.08);
  return launches.map((t) => makeShell(random, t));
}

function line(ctx, size, a, b, width, colour) {
  ctx.strokeStyle = colour;
  ctx.lineWidth = width * size;
  ctx.beginPath();
  ctx.moveTo(a.x * size, a.y * size);
  ctx.lineTo(b.x * size, b.y * size);
  ctx.stroke();
}

function drawShell(ctx, size, shell, now) {
  const t = now - shell.launch;
  if (t < 0) return;
  if (t < shell.rise) {
    const rocketAt = (u) => {
      const up = 1 - (1 - Math.max(0, u)) ** 2;
      return {
        x: shell.from.x + (shell.burst.x - shell.from.x) * up,
        y: shell.from.y + (shell.burst.y - shell.from.y) * up,
      };
    };
    const u = t / shell.rise;
    line(ctx, size, rocketAt(u - 0.15), rocketAt(u), 0.005, "hsl(40 100% 75% / .9)");
    return;
  }
  const dt = t - shell.rise;
  if (dt < 0.18) {
    const glow = ctx.createRadialGradient(shell.burst.x * size, shell.burst.y * size, 0,
      shell.burst.x * size, shell.burst.y * size, 0.18 * size);
    glow.addColorStop(0, `hsl(${shell.hue} 100% 85% / ${0.7 * (1 - dt / 0.18)})`);
    glow.addColorStop(1, `hsl(${shell.hue} 100% 60% / 0)`);
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, size, size);
  }
  shell.sparks.forEach((spark, i) => {
    if (dt > spark.life) return;
    const left = 1 - dt / spark.life;
    const flicker = left < 0.35 && Math.abs(Math.sin((now * 37 + i) * 12.9898) * 43758.5) % 1 > 0.3 ? 0.25 : 1;
    const alpha = left * left * flicker;
    const colour = `hsl(${spark.hue} ${spark.saturation}% ${55 + 35 * left}% / ${alpha})`;
    const head = sparkAt(spark, shell.burst, dt);
    line(ctx, size, sparkAt(spark, shell.burst, Math.max(0, dt - spark.trail)), head, 0.006, colour);
    line(ctx, size, head, head, 0.011, `hsl(${spark.hue} 100% 92% / ${alpha})`);
  });
}

/* Flames, in squares, round a king: each tongue rises from the king's foot, narrows, cools from
   white-yellow to red and dies, then starts again with its own period and phase, so the fire
   never ends and any moment can be drawn from the time alone. A few embers float higher. */
function makeFire(seed) {
  const random = seededRandom(seed);
  const tongues = Array.from({ length: 110 }, () => ({
    x: (random() - 0.5) * 0.9,
    life: 0.6 + random() * 0.55,
    phase: random(),
    sway: random() * 2 * Math.PI,
    swayBy: 0.05 + random() * 0.1,
    rise: 1.1 + random() * 1,
    size: 0.3 + random() * 0.22,
  }));
  const embers = Array.from({ length: 14 }, () => ({
    x: (random() - 0.5) * 0.7,
    life: 1.4 + random() * 1.2,
    phase: random(),
    sway: random() * 2 * Math.PI,
    swayBy: 0.15 + random() * 0.2,
    rise: 2 + random() * 1.2,
    size: 0.035 + random() * 0.03,
  }));
  return { tongues, embers };
}

/* A soft round blob of one colour, drawn once and stamped many times. */
function blob(colour) {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 64;
  const ctx = canvas.getContext("2d");
  const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, colour);
  g.addColorStop(1, "rgb(0 0 0 / 0)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 64);
  return canvas;
}

const FLAME_BLOBS = [
  blob("rgb(255 245 190 / 1)"), blob("rgb(255 170 40 / 1)"), blob("rgb(230 60 10 / 1)"),
];
const EMBER_BLOB = blob("rgb(255 200 90 / 1)");

function drawFire(ctx, size, now, fire, king, front) {
  const square = size / 8;
  const foot = { x: king.x * size, y: king.y * size + 0.4 * square };
  const flicker = 0.85 + 0.1 * Math.sin(now * 13) + 0.05 * Math.sin(now * 31);
  ctx.globalCompositeOperation = "lighter";
  if (!front) {
    const glow = ctx.createRadialGradient(foot.x, foot.y - 0.3 * square, 0, foot.x, foot.y - 0.3 * square, 1.3 * square);
    glow.addColorStop(0, `rgb(255 90 0 / ${0.55 * flicker})`);
    glow.addColorStop(1, "rgb(120 0 0 / 0)");
    ctx.fillStyle = glow;
    ctx.fillRect(foot.x - 1.5 * square, foot.y - 2 * square, 3 * square, 3 * square);
  }
  const stamp = (p, i, sprite, strength) => {
    const cycles = now / p.life + p.phase;
    const age = cycles % 1;
    const nudge = (seededRandom(i * 7919 + Math.floor(cycles) * 104729)() - 0.5) * 0.2;
    const x = foot.x + ((p.x + nudge) * (1 - 0.6 * age) + Math.sin(now * 5 + p.sway) * p.swayBy * age) * square;
    const y = foot.y - age * p.rise * square;
    const r = p.size * square * (1 - 0.6 * age);
    ctx.globalAlpha = Math.max(0, strength * (1 - age) ** 1.2);
    ctx.drawImage(sprite(age), x - r, y - r, 2 * r, 2 * r);
  };
  fire.tongues.forEach((p, i) => {
    if (front && i % 3) return;
    // In front, only the cooler orange and red, faint, so the king still shows through.
    const sprite = front
      ? (age) => FLAME_BLOBS[age < 0.4 ? 1 : 2]
      : (age) => FLAME_BLOBS[age < 0.2 ? 0 : age < 0.5 ? 1 : 2];
    stamp(p, i, sprite, front ? 0.3 : 0.85);
  });
  if (!front) fire.embers.forEach((p, i) => stamp(p, 1000 + i, () => EMBER_BLOB, 1));
  ctx.globalAlpha = 1;
}

/* Coronation: the winning king rises to a throne at the board's centre and grows, its pieces
   hop in to form a court in an arc below it, a crown drops onto its head with a flash, gold
   sparks and rays, the court bows in a wave, the king spins, glitter falls, then the board
   returns. The pieces are clones, so the board's own are only hidden (and the loser's greyed),
   by animations that cancel() undoes. Positions are in squares from the board's top-left. */
const CORONATION_MS = 8000;
const CROWN_DROP = { delay: 1900, duration: 1100, land: 0.75 };
const CROWN_LANDS = CROWN_DROP.delay + CROWN_DROP.duration * CROWN_DROP.land;
const THRONE = { x: 3.5, y: 3.1 };   // the king's centre, grown to MONARCH_SCALE
const MONARCH_SCALE = 2;
const CROWN_IN_KING = { top: -0.08, height: 0.44 };   // in the king's square (see animations.css)
const COURT_ORDER = { queen: 0, rook: 1, bishop: 2, knight: 3, pawn: 4 };
const CROWN_SVG = `
<svg viewBox="-8 -8 116 82" aria-hidden="true">
  <defs><linearGradient id="crown-gold" x1="0" y1="0" x2="0" y2="1">
    <stop offset="0" stop-color="#fff6b0"/><stop offset=".45" stop-color="#f5c400"/>
    <stop offset="1" stop-color="#a86a00"/></linearGradient></defs>
  <path d="M6 56 L0 14 L26 36 L50 2 L74 36 L100 14 L94 56 Z" fill="url(#crown-gold)"
    stroke="#6b4300" stroke-width="3" stroke-linejoin="round"/>
  <rect x="4" y="54" width="92" height="14" rx="3" fill="url(#crown-gold)" stroke="#6b4300" stroke-width="3"/>
  <circle cx="0" cy="12" r="6" fill="#e0203a" stroke="#6b4300" stroke-width="2"/>
  <circle cx="50" cy="0" r="7" fill="#2a6cf0" stroke="#6b4300" stroke-width="2"/>
  <circle cx="100" cy="12" r="6" fill="#e0203a" stroke="#6b4300" stroke-width="2"/>
  <circle cx="28" cy="61" r="4" fill="#18b060"/><circle cx="50" cy="61" r="4.5" fill="#e0203a"/>
  <circle cx="72" cy="61" r="4" fill="#18b060"/>
</svg>`;

/* A square's top-left corner, in squares from the board's top-left. */
function squareCorner(square, orientation) {
  const c = squareCentre(square, orientation);
  return { x: c.x * 8 - 0.5, y: c.y * 8 - 0.5 };
}

/* The translate for an offset in squares, for an element one square wide. */
function translateBy(dx, dy) {
  return `${dx * 100}% ${dy * 100}%`;
}

/* Keyframes for a hop by (dx, dy) squares, `lift` squares high at its peak. */
function hopFrames(dx, dy, lift, steps = 12) {
  return Array.from({ length: steps + 1 }, (_, i) => {
    const u = i / steps;
    const e = u < 0.5 ? 2 * u * u : 1 - 2 * (1 - u) ** 2;
    return { translate: translateBy(dx * e, dy * e - lift * 4 * e * (1 - e)) };
  });
}

/* Keyframes arriving from an offset of (dx, dy) squares, `lift` squares high at the peak. */
function arriveFrames(dx, dy, lift, steps = 12) {
  return Array.from({ length: steps + 1 }, (_, i) => {
    const u = i / steps;
    const e = u < 0.5 ? 2 * u * u : 1 - 2 * (1 - u) ** 2;
    return { translate: translateBy(dx * (1 - e), dy * (1 - e) - lift * 4 * e * (1 - e)) };
  });
}

/* Each courtier's place, as centres in squares: up to seven on an arc below the throne, the
   rest on a wider arc beyond, kept on the board. */
function courtPlaces(count) {
  const inner = Math.min(count, 7);
  return Array.from({ length: count }, (_, i) => {
    const outer = i >= inner;
    const k = outer ? i - inner : i;
    const n = outer ? count - inner : inner;
    const [from, to] = outer ? [170, 10] : [160, 20];
    const degrees = n === 1 ? 90 : from + ((to - from) * k) / (n - 1);
    const radius = outer ? 3.3 : 2.3;
    const angle = (degrees * Math.PI) / 180;
    const clamp = (v) => Math.min(7.5, Math.max(0.5, v));
    return {
      x: clamp(THRONE.x + radius * Math.cos(angle)),
      y: clamp(THRONE.y + radius * Math.sin(angle)),
    };
  });
}

/* The court: the winner's pieces but the king, the strongest on the inner arc, and each arc
   filled left to right in the order the pieces stand, so their hops seldom cross. */
function seatCourt(courtiers, orientation) {
  const byRank = courtiers
    .map((el) => ({ el, from: squareCorner(el.cgKey, orientation), role: roleOf(el) }))
    .sort((a, b) => COURT_ORDER[a.role] - COURT_ORDER[b.role]);
  const inner = byRank.slice(0, 7).sort((a, b) => a.from.x - b.from.x);
  const outer = byRank.slice(7).sort((a, b) => a.from.x - b.from.x);
  const places = courtPlaces(courtiers.length);
  return [...inner, ...outer].map((c, i) => ({ ...c, place: places[i] }));
}

function roleOf(pieceEl) {
  return Object.keys(COURT_ORDER).find((role) => pieceEl.classList.contains(role)) ?? "king";
}

/* A four-pointed sparkle of radius r. */
function sparkle(ctx, x, y, r, angle, colour) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  ctx.fillStyle = colour;
  ctx.beginPath();
  for (let i = 0; i < 8; i++) {
    const reach = i % 2 ? r * 0.28 : r;
    ctx.lineTo(Math.cos((i * Math.PI) / 4) * reach, Math.sin((i * Math.PI) / 4) * reach);
  }
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

/* Gold sparks bursting from the crown as it lands at `lands` ms, then glitter drifting down until
   the end at `end`. */
function makeRegalia(seed, crown, { lands = CROWN_LANDS, end = CORONATION_MS } = {}) {
  const random = seededRandom(seed);
  const sparks = Array.from({ length: 90 }, () => {
    const angle = random() * 2 * Math.PI;
    const v = 0.2 + random() * 0.45;
    return {
      vx: Math.cos(angle) * v, vy: Math.sin(angle) * v - 0.12, drag: 1.6,
      life: 0.9 + random() * 0.9, hue: 38 + random() * 18, spin: random() * 6,
    };
  });
  const glitter = Array.from({ length: 160 }, () => ({
    start: lands / 1000 + 0.2 + random() * 3.8,
    x: random(), fall: 0.1 + random() * 0.14, sway: random() * 2 * Math.PI,
    swayBy: 0.01 + random() * 0.025, size: 0.006 + random() * 0.009,
    hue: 36 + random() * 22, spin: random() * 6,
  }));
  return { crown, sparks, glitter, lands, end };
}

function drawRegalia(ctx, size, now, { crown, sparks, glitter, lands, end }) {
  const fadeOut = Math.min(1, Math.max(0, (end / 1000 - now) / 0.8));
  ctx.globalCompositeOperation = "lighter";
  const dt = now - lands / 1000;
  if (dt >= 0) sparks.forEach((spark) => {
    if (dt > spark.life) return;
    const left = 1 - dt / spark.life;
    const p = sparkAt(spark, crown, dt);
    sparkle(ctx, p.x * size, p.y * size, (0.008 + 0.012 * left) * size, spark.spin + dt * 4,
      `hsl(${spark.hue} 100% ${60 + 30 * left}% / ${left})`);
  });
  glitter.forEach((g) => {
    const t = now - g.start;
    const y = -0.03 + g.fall * t;
    if (t < 0 || y > 1.04) return;
    const x = g.x + Math.sin(now * 2 + g.sway) * g.swayBy;
    const shine = 0.55 + 0.45 * Math.sin(now * 9 + g.spin * 5);
    sparkle(ctx, x * size, y * size, g.size * size * (0.6 + 0.4 * shine), g.spin + now * 2,
      `hsl(${g.hue} 100% ${55 + 35 * shine}% / ${shine * fadeOut})`);
  });
}

/* Exploding board: the mated king blows up. The board breaks into its 64 squares, each carrying
   its piece, which fly off in a shock wave, tumbling and falling; the winning king floats alone
   over a starry void; then time runs backwards and the board reassembles. Positions are in
   squares from the board's top-left, times in ms. */
const EXPLODE_MS = 8000;
const BLAST_AT = 700;        // the mated king bursts
const FLIGHT = 1600;         // each square's flight, and its return
const REWIND_AT = 5200;      // the farthest square starts back
const SHOCK_DELAY = 45;      // per square of distance from the blast
const TILE_GRAVITY = 16;     // squares per s^2

/* A square's flight: away from the blast, faster the nearer it was, kicked upwards, tumbling
   about a random axis; it leaves as the shock wave reaches it and comes back in reverse order. */
function tileFlight(col, row, epicentre, maxDist, random) {
  const dx = col + 0.5 - epicentre.x, dy = row + 0.5 - epicentre.y;
  const dist = Math.hypot(dx, dy);
  const dir = dist === 0 ? { x: 0, y: -1 } : { x: dx / dist, y: dy / dist };
  const speed = 8 / (1 + 0.6 * dist) + 1.5 + random() * 1.5;
  return {
    vx: dir.x * speed,
    vy: dir.y * speed - 3 - random() * 2,
    axis: [random() * 2 - 1, random() * 2 - 1, (random() * 2 - 1) * 0.3].map((a) => a.toFixed(3)).join(" "),
    spin: (300 + random() * 600) * (random() < 0.5 ? -1 : 1),
    leave: BLAST_AT + dist * SHOCK_DELAY,
    back: REWIND_AT + (maxDist - dist) * SHOCK_DELAY,
  };
}

/* The whole run's keyframes for one square: home, the flight sampled in time (so the curve is
   the physics, not an easing), out of sight, the flight backwards, home. */
function flightFrames(f, off, steps = 16) {
  const at = (u) => {
    const t = (u * FLIGHT) / 1000;
    return {
      translate: translateBy(f.vx * t, f.vy * t + 0.5 * TILE_GRAVITY * t * t),
      rotate: `${f.axis} ${f.spin * u}deg`,
      scale: 1 + 0.4 * Math.sin(Math.PI * u),
      opacity: u < 0.6 ? 1 : 1 - (u - 0.6) / 0.4,
    };
  };
  const out = Array.from({ length: steps + 1 }, (_, i) =>
    ({ ...at(i / steps), offset: off(f.leave + (FLIGHT * i) / steps) }));
  const back = Array.from({ length: steps + 1 }, (_, i) =>
    ({ ...at(1 - i / steps), offset: off(f.back + (FLIGHT * i) / steps) }));
  return [{ ...at(0), offset: 0 }, ...out, ...back, { ...at(0), offset: 1 }];
}

/* Stars for the void behind the board, each twinkling at its own rate. */
function makeStars(random) {
  return Array.from({ length: 110 }, () => ({
    x: random(), y: random(), r: 0.0015 + random() * 0.003,
    rate: 1 + random() * 3, phase: random() * 2 * Math.PI, hue: 200 + random() * 60,
  }));
}

function drawVoid(ctx, size, now, stars) {
  const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, 0.75 * size);
  g.addColorStop(0, "rgb(30 18 60)");
  g.addColorStop(1, "rgb(4 4 14)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  stars.forEach((s) => {
    const shine = 0.5 + 0.5 * Math.sin(now * s.rate + s.phase);
    ctx.fillStyle = `hsl(${s.hue} 80% 85% / ${0.3 + 0.7 * shine})`;
    ctx.beginPath();
    ctx.arc(s.x * size, s.y * size, s.r * size * (0.7 + 0.5 * shine), 0, 2 * Math.PI);
    ctx.fill();
  });
}

/* The blast's sparks: hot, fast and short-lived, flung from the mated king's square. */
function makeBlast(random, origin) {
  const sparks = Array.from({ length: 140 }, () => {
    const angle = random() * 2 * Math.PI;
    const v = 0.35 + random() * 0.75;
    return {
      vx: Math.cos(angle) * v, vy: Math.sin(angle) * v - 0.1, drag: 1.4,
      life: 0.5 + random() * 0.9, hue: 10 + random() * 40, trail: 0.08,
    };
  });
  return { origin, sparks };
}

function drawBlast(ctx, size, now, { origin, sparks, at = BLAST_AT }) {
  const dt = now - at / 1000;
  if (dt < 0) return;
  ctx.globalCompositeOperation = "lighter";
  ctx.lineCap = "round";
  sparks.forEach((spark) => {
    if (dt > spark.life) return;
    const left = 1 - dt / spark.life;
    const head = sparkAt(spark, origin, dt);
    const tail = sparkAt(spark, origin, Math.max(0, dt - spark.trail));
    line(ctx, size, tail, head, 0.006, `hsl(${spark.hue} 100% ${50 + 40 * left}% / ${left})`);
  });
}

/* Replay: the whole game flips past on the board, unhurried at first, a blur through the middle,
   slowing again towards the end; every capture flashes. Then a breath, the mating move glides in
   slowly, the mated king's square bursts and the board shakes. A bar along the bottom fills as
   the game goes and a label names each move. The board itself shows the game (the board is
   driven from the time, so ?t= works), and restoreBoard() puts the board back at the end. The
   game page passes its own game as `replay`; the demo page uses REPLAY_GAME. */
// VBKN's longest 5+0 win by mate in Building Habits: a Sicilian, a long king walk, two queens.
const REPLAY_GAME = {
  white: "VBKN", whiteElo: 1389, black: "MisterChance", blackElo: 1441, date: "2021",
  result: "1-0",
  moves: `e4 c5 Nf3 Nc6 c3 g6 d4 cxd4 cxd4 Bg7 Nc3 e6 d5 exd5 exd5 Ne5 Nxe5 Bxe5 Bc4 d6 O-O Ne7
    Re1 O-O h3 a6 Be3 b5 Bb3 Bb7 Qd2 Nf5 Bg5 Qc7 Rac1 Qb6 Ne4 Qd4 Qxd4 Nxd4 Rc7 Rab8 Be7 Rfe8
    Kf1 Nxb3 axb3 Bxd5 Nxd6 Bxd6 Bxd6 Rxe1+ Kxe1 Rd8 Be7 Re8 Kd2 Bxb3 h4 Be6 g3 Rc8 Rxc8+ Bxc8
    Kc3 f5 Kb4 Kf7 Bg5 Ke6 Kc5 Kd7 Kb6 b4 Kc5 b3 Kb4 Ke6 Kxb3 Kd5 Kb4 Kc6 Be3 Bb7 Kc4 h5 Kd4
    Kb5 Bg5 Ka4 f4 Kb3 Ke5 Kxb2 Kf6 a5 Kxg6 a4 Kxh5 a3 Kg6 a2 Bf6+ Kb1 h5 a1=Q Bxa1 Kxa1 h6
    Bc8 h7 Be6 h8=Q+ Kb1 Qe5 Kc2 Kf6 Kd3 Qxe6 Kd2 Qxf5 Kc3 Qe5+ Kc4 f5 Kd3 Kg6 Kd2 f6 Kd3 Qe7
    Kc4 f7 Kb5 f8=Q Kc4 Qfd8 Kc3 Qec7+ Kb3 Qdb8+ Ka3 Qca7#`,
};
const REPLAY = {
  intro: 900,       // the start position and the title, before the first move
  slow: 260,        // ms per move at the start and the end
  fast: 22,         // ms per move through the middle
  breath: 800,      // the pause before the mating move
  mateGlide: 800,   // the mating move's own animation
  hold: 2800,       // the final position, before the demo comes back
};
const REPLAY_LABEL_GAP = 0.06; // the move label's centre, below the board, in board widths

/* When each move is played, in ms: an ease from slow to fast and back, then the mate. */
function replayTimes(count) {
  const times = [];
  let t = REPLAY.intro;
  for (let i = 0; i < count - 1; i++) {
    times.push(t);
    const u = i / Math.max(1, count - 2);
    t += REPLAY.fast + (REPLAY.slow - REPLAY.fast) * (1 - Math.sin(Math.PI * u)) ** 4;
  }
  times.push(t + REPLAY.breath);
  return times;
}

/* The square of `colour`'s king ("w" or "b") in a FEN. */
function kingSquareIn(fen, colour) {
  const rows = fen.split(" ")[0].split("/");
  const king = colour === "w" ? "K" : "k";
  for (let r = 0; r < 8; r++) {
    let file = 0;
    for (const ch of rows[r]) {
      if (ch === king) return `${String.fromCharCode(97 + file)}${8 - r}`;
      file += /\d/.test(ch) ? Number(ch) : 1;
    }
  }
  return null;
}

/* A rounded label centred at (x, y), in canvas pixels. */
function pill(ctx, size, text, x, y, alpha) {
  if (alpha <= 0) return;
  ctx.font = `600 ${0.042 * size}px system-ui, sans-serif`;
  const w = ctx.measureText(text).width + 0.05 * size, h = 0.07 * size;
  ctx.globalAlpha = alpha;
  ctx.fillStyle = "rgb(0 0 0 / .62)";
  ctx.beginPath();
  ctx.roundRect(x - w / 2, y - h / 2, w, h, h / 2);
  ctx.fill();
  ctx.fillStyle = "#fff";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(text, x, y + 0.002 * size);
  ctx.globalAlpha = 1;
}

function moveLabel(move, index) {
  const number = Math.floor(index / 2) + 1;
  return index % 2 === 0 ? `${number}. ${move.san}` : `${number}… ${move.san}`;
}

/* Tipped king: the mated king wobbles, harder and harder, and topples over with a thud and a puff
   of dust that makes its own side flinch; then it rolls off the edge of the board and falls, and
   the winning king hops for joy. Positions are in squares from the board's top-left, times in ms. */
const TIP_MS = 4900;
const TIP = { wobbles: 150, leans: 1300, lands: 1700, rolls: 2250, edge: 2850, gone: 3400, cheer: 3400 };
const TIP_WOBBLE_MS = 130;
const TWINKLE_MS = 700;

/* The mated king's rotation while it wobbles and falls, `dir` 1 to fall right, -1 left. */
function tipFrames(dir) {
  const end = TIP.lands + 450;
  const at = (ms) => ms / end;
  const wobble = Array.from({ length: 8 }, (_, i) => ({
    rotate: `${(i % 2 ? 1 : -1) * dir * (3 + 1.8 * i)}deg`, offset: at(TIP.wobbles + TIP_WOBBLE_MS * (i + 1)), easing: "ease-in-out",
  }));
  return [
    { rotate: "0deg", easing: "ease-in-out" },
    { rotate: "0deg", offset: at(TIP.wobbles), easing: "ease-in-out" },
    ...wobble.filter((f) => f.offset < at(TIP.leans)),
    { rotate: `${-8 * dir}deg`, offset: at(TIP.leans), easing: "cubic-bezier(.55, 0, 1, .6)" },
    { rotate: `${90 * dir}deg`, offset: at(TIP.lands), easing: "ease-out" },
    { rotate: `${78 * dir}deg`, offset: at(TIP.lands + 150), easing: "ease-in" },
    { rotate: `${90 * dir}deg`, offset: at(TIP.lands + 300) },
    { rotate: `${90 * dir}deg` },
  ];
}

/* Dust from where the king hits the board, and gold sparkles round the winner when it cheers. */
function makeDust(seed, impact, dir, winner) {
  const random = seededRandom(seed);
  const dust = Array.from({ length: 46 }, () => {
    const along = random();
    return {
      x: impact.x + dir * along * 0.9, y: impact.y - 0.05 + random() * 0.1,
      vx: (random() - 0.5) * 1.6 + dir * 0.3, vy: -0.2 - random() * 0.7,
      life: 0.6 + random() * 0.7, size: 0.08 + random() * 0.12, shade: 150 + random() * 60,
    };
  });
  const twinkles = Array.from({ length: 18 }, () => ({
    x: winner.x + 0.5 + (random() - 0.5) * 1.8, y: winner.y + 0.5 + (random() - 0.5) * 1.8,
    start: TIP.cheer + random() * (TIP_MS - TIP.cheer - TWINKLE_MS), spin: random() * 6,
  }));
  return { dust, twinkles };
}

function drawDust(ctx, size, now, { dust, twinkles }) {
  const sq = size / 8;
  const dt = now - TIP.lands / 1000;
  if (dt >= 0) dust.forEach((d) => {
    if (dt > d.life) return;
    const k = dt / d.life;
    const drag = (1 - Math.exp(-3 * dt)) / 3;
    const x = (d.x + d.vx * drag) * sq, y = (d.y + d.vy * drag) * sq;
    ctx.fillStyle = `rgb(${d.shade} ${d.shade - 12} ${d.shade - 30} / ${0.55 * (1 - k)})`;
    ctx.beginPath();
    ctx.arc(x, y, (d.size + 0.35 * k * d.size * 4) * sq, 0, 2 * Math.PI);
    ctx.fill();
  });
  ctx.globalCompositeOperation = "lighter";
  twinkles.forEach((tw) => {
    const age = now * 1000 - tw.start;
    if (age < 0 || age > TWINKLE_MS) return;
    const k = Math.sin((Math.PI * age) / TWINKLE_MS);
    sparkle(ctx, tw.x * sq, tw.y * sq, 0.22 * sq * k, tw.spin + age / 300, `hsl(48 100% 75% / ${k})`);
  });
  ctx.globalCompositeOperation = "source-over";
}

/* Conga line: the winning king leads and the rest of its side hop in behind, then the line snakes
   round the board to "one, two, three, kick!", swaying on the beat and kicking out on the fourth,
   alternate sides each bar, lighting the squares it dances over like a disco floor. Then everyone
   hops home. Positions are in squares from the board's top-left (centres unless "corner"), times
   in ms. */
const CONGA_MS = 10500;
const CONGA_BEAT = 400;
const CONGA_GAP = 0.95;          // between dancers, along the path
const CONGA_SPEED = 2.2;         // squares per second
const CONGA_JOIN = 600;          // each dancer's hop into the line
const CONGA_HOME_AT = CONGA_MS - 1700;
const CONGA_SAMPLE = 40;         // ms between keyframes along the path
const DISCO_GLOW = 1300;         // how long a square stays lit

/* The dance floor's path: a rounded square with a wobble, measured so points can be found by
   distance along it. */
function congaPath() {
  const n = 720;
  const curve = (x) => Math.sign(x) * Math.abs(x) ** 0.55;
  const points = Array.from({ length: n + 1 }, (_, i) => {
    const a = (2 * Math.PI * i) / n;
    const r = 2.75 + 0.3 * Math.sin(6 * a);
    return { x: 3.5 + r * curve(Math.cos(a)), y: 3.5 + r * curve(Math.sin(a)) };
  });
  const lengths = [0];
  for (let i = 1; i <= n; i++)
    lengths.push(lengths[i - 1] + Math.hypot(points[i].x - points[i - 1].x, points[i].y - points[i - 1].y));
  const total = lengths[n];
  const at = (s) => {
    const d = ((s % total) + total) % total;
    let lo = 0, hi = n;
    while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (lengths[mid] <= d) lo = mid; else hi = mid; }
    const k = (d - lengths[lo]) / (lengths[hi] - lengths[lo] || 1);
    return { x: points[lo].x + (points[hi].x - points[lo].x) * k, y: points[lo].y + (points[hi].y - points[lo].y) * k };
  };
  const nearest = (p) => lengths[points.reduce((best, q, i) =>
    (Math.hypot(q.x - p.x, q.y - p.y) < Math.hypot(points[best].x - p.x, points[best].y - p.y) ? i : best), 0)];
  return { at, nearest, total };
}

/* How high a dancer is lifted `since` ms into the dance: a bob on each beat, a hop on the kick. */
function congaLift(since) {
  const beat = Math.floor(since / CONGA_BEAT) % 4;
  const phase = (since % CONGA_BEAT) / CONGA_BEAT;
  return (beat === 3 ? 0.3 : 0.1) * Math.sin(Math.PI * phase);
}

/* The sway for two bars, from the dancer's point of view: hips side to side on beats one to
   three, a kick out on four, right in the first bar, left in the second. */
function congaSway() {
  const bar = (side) => [
    { rotate: `${6 * side}deg` }, { rotate: "0deg" }, { rotate: `${-6 * side}deg` }, { rotate: "0deg" },
    { rotate: `${6 * side}deg` }, { rotate: "0deg" }, { rotate: `${26 * side}deg` }, { rotate: "0deg" },
  ];
  return [{ rotate: "0deg" }, ...bar(1), ...bar(-1)].map((f, i) => ({ ...f, offset: i / 16 }));
}

/* The squares lit by each dancer: when it reached each, and a hue. */
function discoVisits(tracks) {
  const visits = [];
  tracks.forEach((track, d) => {
    let last = null;
    track.forEach(({ at, x, y }) => {
      const key = `${Math.floor(x)},${Math.floor(y)}`;
      if (key === last) return;
      last = key;
      visits.push({ at, col: Math.floor(x), row: Math.floor(y), hue: (at / 7 + d * 50) % 360, leader: d === 0 });
    });
  });
  return visits;
}

function drawDisco(ctx, size, now, visits) {
  const t = now * 1000;
  const sq = size / 8;
  const fade = Math.min(1, Math.max(0, (CONGA_MS - t) / 600));
  visits.forEach((v) => {
    const age = t - v.at;
    if (age < 0 || age > DISCO_GLOW || v.col < 0 || v.col > 7 || v.row < 0 || v.row > 7) return;
    const k = age / DISCO_GLOW;
    const alpha = (v.leader ? 0.75 : 0.45) * (1 - k) * Math.min(1, age / 80) * fade;
    const g = ctx.createRadialGradient((v.col + 0.5) * sq, (v.row + 0.5) * sq, 0, (v.col + 0.5) * sq, (v.row + 0.5) * sq, 0.75 * sq);
    g.addColorStop(0, `hsl(${v.hue} 100% 70% / ${alpha})`);
    g.addColorStop(1, `hsl(${v.hue} 100% 50% / ${alpha * 0.55})`);
    ctx.fillStyle = g;
    ctx.fillRect(v.col * sq + 1, v.row * sq + 1, sq - 2, sq - 2);
  });
}

/* Standees: a fighting game's finish camera. After a hit-stop flash the board tilts back into 3D
   and swings round the winning king, every piece standing up off its square like a cardboard
   standee, turned to face the camera so it still looks 2D (like Guilty Gear's sprites on a 3D
   stage). The mated king wobbles and topples flat, the winner hops, and the camera slams back down
   to the flat board. The camera is a function of time, sampled into keyframes, so each standee can
   undo the board's turn exactly. Times in ms. */
const STAND_MS = 4300;
const STAND = {
  whip: 160, tilted: 1000, drift: 3000, flat: 3800, cheer: 1050, wobble: 1250, topple: 1500, toppled: 1950,
};
const STAND_TILT = 60;
// The camera's tilt and orbit (from, to) in degrees, and zoom (from, to), for Standees.
const STAND_LOOK = { tilt: STAND_TILT, orbit: [-30, 25], zoom: [1.55, 1.7] };
const STAND_PERSPECTIVE = 2;               // the camera's distance in board widths (animations.css)
const STAND_KING_AT = { x: 0.5, y: 0.56 }; // where the camera puts the winning king, in board widths
const STAND_STEP = 25;                     // ms between sampled keyframes

const easeOutCubic = (u) => 1 - (1 - u) ** 3;
const easeInOutSine = (u) => (1 - Math.cos(Math.PI * u)) / 2;

/* The camera at `t`, on the timeline `times` (whip, tilted, drift, flat), moving as `look` says:
   how far it has panned to the king (0 to 1), its tilt and orbit in degrees, and its zoom, between
   `zoom`[0] and [1] while tilted. */
function standCamera(t, zoom, times = STAND, look = STAND_LOOK) {
  if (t <= times.whip || t >= times.flat) return { pan: 0, tilt: 0, orbit: 0, zoom: 1 };
  if (t < times.tilted) {
    const e = easeOutCubic((t - times.whip) / (times.tilted - times.whip));
    return { pan: e, tilt: look.tilt * e, orbit: look.orbit[0] * e, zoom: 1 + (zoom[0] - 1) * e };
  }
  const v = Math.min(1, (t - times.tilted) / (times.drift - times.tilted));
  const orbit = look.orbit[0] + (look.orbit[1] - look.orbit[0]) * easeInOutSine(v);
  const held = zoom[0] + (zoom[1] - zoom[0]) * v;
  // Back down slowly at first, then slam flat.
  const k = t < times.drift ? 1 : 1 - ((t - times.drift) / (times.flat - times.drift)) ** 2;
  return { pan: k, tilt: look.tilt * k, orbit: orbit * k, zoom: 1 + (held - 1) * k };
}

/* `look`'s zoom, held down so that no corner of the board, turning about the king, comes more than
   halfway to the camera. */
function standZoom(king, look = STAND_LOOK) {
  const sin = Math.sin((look.tilt * Math.PI) / 180);
  const orbits = Array.from({ length: 12 }, (_, i) => look.orbit[0] + ((look.orbit[1] - look.orbit[0]) * i) / 11);
  const reach = Math.max(...[0, 1].flatMap((x) => [0, 1].flatMap((y) => orbits.map((o) => {
    const r = (o * Math.PI) / 180;
    return (x - king.x) * Math.sin(r) + (y - king.y) * Math.cos(r);
  }))));
  const limit = reach > 0 ? (0.5 * STAND_PERSPECTIVE) / (reach * sin) : Infinity;
  return look.zoom.map((z) => Math.max(1, Math.min(z, limit)));
}

/* How far the mated king has fallen at `t`, 0 standing to 1 flat, with a bounce as it lands. */
function toppleFall(t) {
  if (t < STAND.topple) return 0;
  const u = Math.min(1, (t - STAND.topple) / (STAND.toppled - STAND.topple));
  if (u < 0.6) return (u / 0.6) ** 2;
  if (u < 0.8) return 1 - 0.12 * Math.sin((Math.PI * (u - 0.6)) / 0.2);
  return 1 - 0.04 * Math.sin((Math.PI * (u - 0.8)) / 0.2);
}

/* The mated king's rocking before it falls, growing, in degrees. */
function toppleWobble(t) {
  if (t < STAND.wobble || t >= STAND.topple) return 0;
  const u = (t - STAND.wobble) / (STAND.topple - STAND.wobble);
  return 7 * u * Math.sin(4 * Math.PI * u);
}

/* Keyframes for `ms`, frame(t) sampled every STAND_STEP ms. */
function sampleFrames(ms, frame) {
  const n = Math.ceil(ms / STAND_STEP);
  return Array.from({ length: n + 1 }, (_, i) => {
    const t = Math.min(ms, i * STAND_STEP);
    return { ...frame(t), offset: t / ms };
  });
}

/* The 3D stage for Standees and Rising blocks, in the `over` layer: an arena (with turning speed
   lines) to hide the real board, a camera, the stage it looks at, which turns about the winning
   king at `centre`, and a flash above it all. */
function standStage(over, centre) {
  const lines = element("standee-lines", element("standee-arena", over));
  const stage = element("standee-stage", element("standee-camera", over));
  stage.style.transformOrigin = `${centre.x * 100}% ${centre.y * 100}%`;
  return { stage, lines, flash: element("standee-flash", over) };
}

/* The stage's turn for the camera `c`: the winning king (at `centre`) panned to STAND_KING_AT, and
   `down` board widths further down the screen. */
function stageFrame(c, centre, down = 0) {
  const dx = c.pan * (STAND_KING_AT.x - centre.x) * 100, dy = c.pan * (STAND_KING_AT.y + down - centre.y) * 100;
  return { transform: `translate(${dx}%, ${dy}%) rotateX(${c.tilt}deg) rotateZ(${c.orbit}deg) scale3d(${c.zoom}, ${c.zoom}, ${c.zoom})` };
}

/* Where a point on the stage shows on screen, in board widths, for the camera `c` (with the stage
   turned by stageFrame): (x, y) on the floor, z up off it, then `up` straight up the screen, as on
   a standee. */
function stagePoint(c, centre, { x, y, z = 0, up = 0 }, down = 0) {
  const qx = (x - centre.x) * c.zoom, qy = (y - centre.y) * c.zoom, qz = z * c.zoom;
  const o = (c.orbit * Math.PI) / 180, tilt = (c.tilt * Math.PI) / 180;
  const ox = qx * Math.cos(o) - qy * Math.sin(o), oy = qx * Math.sin(o) + qy * Math.cos(o);
  const ty = oy * Math.cos(tilt) - qz * Math.sin(tilt), tz = oy * Math.sin(tilt) + qz * Math.cos(tilt);
  const sx = STAND_KING_AT.x + ox + (1 - c.pan) * (centre.x - STAND_KING_AT.x);
  const sy = STAND_KING_AT.y + down + ty - up * c.zoom + (1 - c.pan) * (centre.y - STAND_KING_AT.y - down);
  const s = STAND_PERSPECTIVE / (STAND_PERSPECTIVE - tz);
  return { x: 0.5 + (sx - 0.5) * s, y: 0.5 + (sy - 0.5) * s, s };
}

/* The turn that undoes the stage's, so a standee faces the camera. */
function billboard(tilt, orbit) {
  return { transform: `rotateZ(${-orbit}deg) rotateX(${-tilt}deg)` };
}

/* A copy of the board with its highlights and coordinates, but not its pieces. Chessground
   places squares in pixels; the copies are placed by their keys, in case the board has been
   resized since. */
function floorCopy(cgBoard, coords, orientation) {
  const floor = cgBoard.cloneNode(true);
  floor.querySelectorAll("piece").forEach((el) => el.remove());
  const squares = [...cgBoard.querySelectorAll("square")];
  floor.querySelectorAll("square").forEach((el, i) => {
    if (!squares[i].cgKey) return;
    const corner = squareCorner(squares[i].cgKey, orientation);
    el.style.transform = "none";
    el.style.left = `${corner.x * 12.5}%`;
    el.style.top = `${corner.y * 12.5}%`;
  });
  floor.append(...coords.map((el) => el.cloneNode(true)));
  return floor;
}

/* A copy of the board with its highlights and coordinates, and copies of `pieces` placed by their
   keys (see animations.css: .fx cg-board.picture). */
function boardPicture(cgBoard, coords, orientation, pieces) {
  const picture = floorCopy(cgBoard, coords, orientation);
  picture.classList.add("picture");
  pieces.forEach((source) => {
    const corner = squareCorner(source.cgKey, orientation);
    const piece = document.createElement("piece");
    piece.className = source.className;
    piece.style.left = `${corner.x * 12.5}%`;
    piece.style.top = `${corner.y * 12.5}%`;
    picture.append(piece);
  });
  return picture;
}

/* A standee's piece cheering or sulking: the winning king hops twice from `cheer` and glows from
   `glow`[0], fading from [1] to [2]; the rest of its side hop once, one after another by `index`;
   the losers are dimmed from `dim`[0] (fully by [1]) to [2] (back by [3]). */
function cheerAnimations(piece, kind, { ms, cheer, glow, dim, index }) {
  const at = (t) => t / ms;
  if (kind === "king") return [
    piece.animate([
      { translate: "0 0", easing: "ease-out" }, { translate: "0 -32%", offset: 0.22, easing: "ease-in" },
      { translate: "0 0", offset: 0.45, easing: "ease-out" }, { translate: "0 -32%", offset: 0.67, easing: "ease-in" },
      { translate: "0 0" },
    ], { duration: 1100, delay: cheer }),
    kingGlow(piece, ms, glow),
  ];
  if (kind === "winner") return [piece.animate([
    { translate: "0 0", easing: "ease-out" }, { translate: "0 -18%", offset: 0.5, easing: "ease-in" }, { translate: "0 0" },
  ], { duration: 360, delay: cheer + 150 + 25 * index })];
  return [loserDim(piece, ms, dim)];
}

/* The winning king's glow, over `ms`: on by `glow`[0], fading from [1], gone by [2]. */
function kingGlow(piece, ms, glow) {
  const at = (t) => t / ms;
  const lit = "drop-shadow(0 0 1.5cqw hsl(48 100% 60% / .95))";
  const unlit = "drop-shadow(0 0 0 hsl(48 100% 60% / 0))";
  return piece.animate([
    { filter: unlit }, { filter: lit, offset: at(glow[0]) },
    { filter: lit, offset: at(glow[1]) }, { filter: unlit, offset: at(glow[2]) }, { filter: unlit },
  ], { duration: ms });
}

/* A losing piece greyed, over `ms`: from `dim`[0], fully by [1], back from [2], gone by [3]. */
function loserDim(piece, ms, dim) {
  const at = (t) => t / ms;
  const grey = "brightness(.55) saturate(.4)";
  return piece.animate([
    { filter: "none" }, { filter: "none", offset: at(dim[0]) }, { filter: grey, offset: at(dim[1]) },
    { filter: grey, offset: at(dim[2]) }, { filter: "none", offset: at(dim[3]) }, { filter: "none" },
  ], { duration: ms });
}

/* The end of a stage show: the speed lines turn, the opening flash fades, and when the camera
   lands at `flat` there's a flash and a jolt; then the layer fades, showing the board below. */
function standFinish({ ms, flat, lines, flash, over, boardEl, flashAt = 0 }) {
  const at = (t) => t / ms;
  const before = flashAt ? [{ opacity: 0 }, { opacity: 0, offset: at(flashAt) }] : [];
  return [
    lines.animate([{ rotate: "0deg" }, { rotate: "25deg" }], { duration: ms }),
    flash.animate([
      ...before, { opacity: 1, offset: at(flashAt) }, { opacity: 1, offset: at(flashAt + 40) },
      { opacity: 0, offset: at(flashAt + 260) },
      { opacity: 0, offset: at(flat) }, { opacity: 0.6, offset: at(flat + 30) },
      { opacity: 0, offset: at(flat + 280) }, { opacity: 0 },
    ], { duration: ms, fill: "forwards" }),
    boardEl.animate([
      { translate: "0 0" }, { translate: "0 1.2%" }, { translate: "0 -.8%" }, { translate: "0 .4%" }, { translate: "0 0" },
    ], { duration: 300, delay: flat, easing: "linear" }),
    over.animate([{ opacity: 1 }, { opacity: 1, offset: 0.97 }, { opacity: 0 }], { duration: ms, fill: "forwards" }),
  ];
}

/* Rising blocks: Standees' camera, but the squares rise into blocks. A wave from the mated king
   pushes each square up to its own height, bobbing like an equaliser, the winner's square highest,
   a podium; the mated king's square drops into a pit, taking the king with it. Then the blocks
   settle, from the far side in to the winner, and the camera slams down. Each block's sides hang
   BLOCK_DEPTH squares below its top, so the board looks like a thick slab and the pit has walls.
   Heights in squares, times in ms. */
const BLOCK_MS = 4800;
const BLOCK = {
  whip: 160, tilted: 1000, drift: 3400, flat: 4200, cheer: 1700,
  rise: 450, riseStep: 70, riseFor: 450, pit: 1500, pitFor: 500, sink: 2900, sinkSpread: 600, sinkFor: 450,
};
const BLOCK_PODIUM = 1.3;
const BLOCK_PIT = -1.3;

const easeInOutCubic = (u) => (u < 0.5 ? 4 * u ** 3 : 1 - (2 - 2 * u) ** 3 / 2);
const easeOutBack = (u) => 1 + 2.70158 * (u - 1) ** 3 + 1.70158 * (u - 1) ** 2;
const clamp01 = (u) => Math.min(1, Math.max(0, u));

/* Block `b`'s rise and fall over `ms`, as a few eased keyframes (sampled ones take too long to set
   up for 64 blocks on a phone). A pit falls, faster and faster; the others overshoot and bob, each
   bob a keyframe at the top or bottom of a sine wave, then they sink from `b.down`. */
function blockFrames(b, ms) {
  const at = (t) => t / ms;
  const z = (h, t, easing = "ease-in-out") => ({ transform: `translateZ(${h * 12.5}cqw)`, offset: at(t), easing });
  const top = b.up + b.riseFor;
  const end = b.down + BLOCK.sinkFor;
  if (b.pit) return [z(0, 0), z(0, b.up, "cubic-bezier(.55, 0, 1, .45)"), z(b.height, top), z(b.height, b.down), z(0, end), z(0, ms)];
  const bob = (t) => b.height * (1 + 0.18 * Math.sin((2 * Math.PI * (t - b.up)) / 900 + b.phase));
  // The bob's peaks and troughs: where its phase is a half-turn past a quarter.
  const first = b.up + (((Math.PI / 2 - b.phase) / (2 * Math.PI)) * 900 % 450 + 450) % 450;
  const turns = [];
  for (let t = first; t < b.down - 60; t += 450) if (t > top + 60) turns.push(t);
  return [
    z(0, 0), z(0, b.up, BACK_OUT), z(bob(top), top), ...turns.map((t) => z(bob(t), t)),
    z(bob(b.down), b.down), z(0, end), z(0, ms),
  ];
}

/* A block on `stage` for the square at col, row: its top a window onto a board-sized copy of
   `floor`, so any theme lines up, and its four sides. */
function makeBlock(stage, floor, col, row) {
  const block = element(`block ${(col + row) % 2 ? "dark" : "light"}`, stage);
  block.style.left = `${col * 12.5}%`;
  block.style.top = `${row * 12.5}%`;
  const top = element("block-top", block);
  const face = floor.cloneNode(true);
  face.style.left = `${-col * 100}%`;
  face.style.top = `${-row * 100}%`;
  top.append(face);
  for (const side of ["north", "south", "east", "west"]) element(`block-side ${side}`, block);
  return { block, top };
}

/* A standee of the piece `source` riding `block`, with its shadow on the block's `top`. */
function blockRider(block, top, source) {
  const standee = element("standee", block);
  const piece = document.createElement("piece");
  piece.className = source.className;
  standee.append(piece);
  return { standee, piece, shadow: element("standee-shadow", top) };
}

/* Inverting sunburst: Rising blocks under two counter-turning fans of rays that turn everything
   seen through them to its negative (where the fans cross, back again), punctuated by anime
   impact frames: the scene flicks to its negative, then a stark black-and-white negative streaked
   with speed lines, then back, at the mating blow, as the mated king hits the bottom of his pit,
   and as the camera slams down. Times in ms. */
const BURST_HITS = [0, BLOCK.pit + BLOCK.pitFor, BLOCK.flat];
const BURST_RAYS = { in: 850, on: 1150, off: 3250, out: 3550 };

/* Impact frames in `over` at each of `hits`, over `ms`: negative, stark, negative, gone. They're
   switched with `visibility`, so the stark frame's backdrop filter costs nothing while hidden. The
   stark frame's speed lines spring from `from` (as fractions of the board), if given. */
function impactFrames(over, hits, ms, from) {
  const at = (t) => t / ms;
  const steps = (spans) => [
    { visibility: "hidden" },
    ...hits.flatMap((hit) => spans.flatMap(([from, to]) => [
      { visibility: "hidden", offset: at(hit + from) }, { visibility: "visible", offset: at(hit + from) },
      { visibility: "visible", offset: at(hit + to) }, { visibility: "hidden", offset: at(hit + to) },
    ])),
    { visibility: "hidden", offset: 1 },
  ];
  const stark = element("impact stark", over);
  if (from) {
    stark.style.setProperty("--impact-x", `${from.x * 100}%`);
    stark.style.setProperty("--impact-y", `${from.y * 100}%`);
  }
  return [
    element("impact invert", over).animate(steps([[0, 60], [110, 160]]), { duration: ms }),
    stark.animate(steps([[60, 110]]), { duration: ms }),
  ];
}

/* Throne stairs: Rising blocks built into a stepped pyramid, the winning king's square its peak.
   The camera swings round to look up the stairs at him, from the side the board's centre lies on;
   he grows, a crown drops onto his head with a flash and gold sparks over a sunburst, his side
   bows in a wave and glitter falls; then the stairs sink, the outermost first, and the camera
   slams down. Heights in squares, times in ms. */
const STAIRS_MS = 5800;
const STAIRS = {
  whip: 160, tilted: 1300, drift: 4100, flat: 5000,
  rise: 700, riseStep: 90, riseFor: 500, sink: 3650, sinkStep: 60, sinkFor: 400,
  grow: 1200, growFor: 600, bow: 3000, bowStep: 60, bowFor: 550,
};
const STAIRS_CROWN = { delay: 2050, duration: 900, land: 0.75 };
const STAIRS_LANDS = STAIRS_CROWN.delay + STAIRS_CROWN.duration * STAIRS_CROWN.land;
const STAIRS_TILT = 50;
const STAIR_STEP = 0.28;        // each step's rise, unless the stairs would outgrow the blocks' sides
const STAIR_KING_SCALE = 1.5;
const STAIRS_HEAD = 0.75;       // the crown's middle, in squares above the king's feet (see animations.css)
const STAIRS_HEAD_AT = 0.36;    // how far down the screen the camera holds the king's head

/* A step's keyframes over `ms`: up to `height` from `up` (overshooting), down from `down`. */
function stepFrames(height, up, down, ms) {
  const z = (h, t, easing = "linear") => ({ transform: `translateZ(${h * 12.5}cqw)`, offset: t / ms, easing });
  return [
    z(0, 0), z(0, up, BACK_OUT), z(height, up + STAIRS.riseFor),
    z(height, down, "ease-in"), z(0, down + STAIRS.sinkFor), z(0, ms),
  ];
}

/* Shatter and rewind: the mated king throbs red and cracks spread out from him across the board;
   with an impact frame it bursts into shards, each carrying its share of the board and pieces,
   which fly out towards the camera, tumbling, and hang over a dark void while the winning king,
   glowing, floats to the middle. Then, like a VHS tape rewinding, they fly back together, the
   board snaps whole, the cracks heal and it plays on. Positions in squares, times in ms. */
const SHATTER_MS = 5000;
const SHATTER = {
  crack: 250, cracked: 850, burst: 1000, flown: 1600, rewind: 3300, whole: 4300, healed: 4750, gone: 4850,
};
const SHATTER_RINGS = [0.8, 1.8, 3, 4.4, 6, 8, 11];
const SHATTER_RAYS = 12;
const SHATTER_DEPTH = 3.2;   // the nearest a shard comes, in squares towards the camera

/* `poly` (a list of [x, y]) clipped to the board, 0 to 8 squares each way (Sutherland-Hodgman). */
function clipToBoard(poly) {
  const planes = [[0, 0, 1], [0, 8, -1], [1, 0, 1], [1, 8, -1]];
  return planes.reduce((points, [axis, bound, sign]) => {
    const inside = (p) => sign * (p[axis] - bound) >= 0;
    return points.flatMap((p, i) => {
      const q = points[(i + 1) % points.length];
      const cross = () => {
        const u = (bound - p[axis]) / (q[axis] - p[axis]);
        return [p[0] + (q[0] - p[0]) * u, p[1] + (q[1] - p[1]) * u];
      };
      if (inside(p)) return inside(q) ? [p] : [p, cross()];
      return inside(q) ? [cross()] : [];
    });
  }, poly);
}

/* The board broken from `e`: rays out from it crossed by rings, jittered, each ring's cells
   sharing corners with the next; the innermost cells are slivers round `e`. Returns the shards'
   outlines, clipped to the board, and the cracks between them. */
function fracture(e, random) {
  const angles = Array.from({ length: SHATTER_RAYS }, (_, k) =>
    ((k + 0.5 * random()) / SHATTER_RAYS) * 2 * Math.PI);
  const ring = SHATTER_RINGS.map((r) => angles.map((a) => {
    const reach = r * (0.85 + 0.3 * random());
    const turn = a + (random() - 0.5) * (0.6 * Math.PI) / SHATTER_RAYS;
    return [e.x + reach * Math.cos(turn), e.y + reach * Math.sin(turn)];
  }));
  const centre = [e.x, e.y];
  const cells = angles.flatMap((_, k) => {
    const next = (k + 1) % SHATTER_RAYS;
    return [
      [centre, ring[0][k], ring[0][next]],
      ...SHATTER_RINGS.slice(1).map((_, i) => [ring[i][k], ring[i][next], ring[i + 1][next], ring[i + 1][k]]),
    ];
  });
  const shards = cells.map(clipToBoard).filter((poly) => poly.length >= 3);
  const onEdge = (p, q) => [0, 1].some((axis) => [0, 8].some((b) =>
    Math.abs(p[axis] - b) < 1e-6 && Math.abs(q[axis] - b) < 1e-6));
  const cracks = shards.flatMap((poly) => poly.map((p, i) => [p, poly[(i + 1) % poly.length]]))
    .filter(([p, q]) => !onEdge(p, q));
  return { shards, cracks };
}

/* The cracks from `e`, out to `reach` squares from it (each drawn from its nearer end), on a
   board `size` pixels wide: dark under, light over. */
function drawCracks(ctx, size, e, cracks, reach) {
  if (reach <= 0) return;
  const sq = size / 8;
  const away = (p) => Math.hypot(p[0] - e.x, p[1] - e.y);
  ctx.beginPath();
  cracks.forEach(([p, q]) => {
    const [near, far] = away(p) <= away(q) ? [p, q] : [q, p];
    const a = away(near), b = away(far);
    if (a >= reach) return;
    const u = b <= reach ? 1 : (reach - a) / (b - a);
    ctx.moveTo(near[0] * sq, near[1] * sq);
    ctx.lineTo((near[0] + (far[0] - near[0]) * u) * sq, (near[1] + (far[1] - near[1]) * u) * sq);
  });
  ctx.lineCap = "round";
  ctx.strokeStyle = "rgb(0 0 0 / .6)";
  ctx.lineWidth = size * 0.007;
  ctx.stroke();
  ctx.strokeStyle = "rgb(255 250 240 / .95)";
  ctx.lineWidth = size * 0.0025;
  ctx.stroke();
}

/* A shard's flight from the board: out from `e` and towards the camera, tumbling about a fixed
   axis, slowly drifting while it hangs, then back the way it came. */
function shardFlight(poly, e, random, ms) {
  const at = (t) => t / ms;
  const c = poly.reduce(([x, y], p) => [x + p[0] / poly.length, y + p[1] / poly.length], [0, 0]);
  const dx = c[0] - e.x, dy = c[1] - e.y;
  const d = Math.hypot(dx, dy) || 1;
  const out = 0.5 + 1.1 * random(), drift = 0.2 + 0.4 * random();
  const z = Math.min(SHATTER_DEPTH - 0.5, 0.6 + 2.2 * random());
  const axis = [random() - 0.5, random() - 0.5, 0.3 * (random() - 0.5)];
  const turn = (random() < 0.5 ? -1 : 1) * (50 + 80 * random());
  const pose = (reach, depth, angle) => ({
    transform: `translate3d(${(dx / d) * reach * 12.5}cqw, ${(dy / d) * reach * 12.5}cqw, ${depth * 12.5}cqw) ` +
      `rotate3d(${axis.join(", ")}, ${angle}deg)`,
  });
  const still = pose(0, 0, 0);
  return {
    centre: c,
    depth: z,
    frames: [
      still, { ...still, offset: at(SHATTER.burst), easing: "cubic-bezier(.1, .75, .3, 1)" },
      { ...pose(out, z, turn), offset: at(SHATTER.flown) },
      { ...pose(out + drift, Math.min(SHATTER_DEPTH, z + 0.5), turn * 1.35), offset: at(SHATTER.rewind),
        easing: "cubic-bezier(.6, 0, .9, .4)" },
      { ...still, offset: at(SHATTER.whole) }, { ...still, offset: 1 },
    ],
  };
}

/* Pencil sketch: the board turns, square by square along its rows, into a pencil drawing
   (outlines where the picture's edges are, hatching for its darker parts, on rough paper), but the
   winning king, still in colour. A red ring is drawn round him and a cross on the mated king; the
   colour floods back out from the winning king. The drawing is made once, on a canvas, from the
   board's colours and the pieces' pictures. Times in ms. */
const SKETCH_MS = 6400;
const SKETCH = { start: 300, step: 28, fadeIn: 220, ring: 2350, ringFor: 600, cross: 3100, crossFor: 520, colour: 4300, colourStep: 150, colourFor: 700 };

/* An image of `url`, ready to draw: an SVG with no size of its own (only a viewBox) is given one. */
async function loadPicture(url) {
  const load = (src) => new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = src;
  });
  const img = await load(url);
  if (img.naturalWidth) return img;
  const svg = (await (await fetch(url)).text()).replace(/<svg\b/, '<svg width="256" height="256"');
  const blobUrl = URL.createObjectURL(new Blob([svg], { type: "image/svg+xml" }));
  try { return await load(blobUrl); } finally { URL.revokeObjectURL(blobUrl); }
}

/* The URL of a piece element's picture. */
function pieceUrl(el) {
  return getComputedStyle(el).backgroundImage.match(/url\("?(.*?)"?\)$/)?.[1];
}

/* The board drawn on a canvas `n` pixels wide: its squares and (if `marks`) highlights, and its
   pieces but `skip`. Returns the canvas, `shade`, a canvas of only its black pieces (so the pencil can darken
   them, which in some sets are only grey), and the picture of `skip`. */
async function paintBoard(n, { cgBoard, pieces, orientation, skip, marks = true }) {
  const blank = () => Object.assign(document.createElement("canvas"), { width: n, height: n });
  const canvas = blank();
  const shade = blank();
  const ctx = canvas.getContext("2d");
  const sq = n / 8;
  const look = getComputedStyle(cgBoard.closest(".cg-wrap") ?? cgBoard);
  const light = look.getPropertyValue("--cg-light").trim() || "#f0d9b5";
  const dark = look.getPropertyValue("--cg-dark").trim() || "#b58863";
  for (let i = 0; i < 64; i++) {
    const x = i % 8, y = Math.floor(i / 8);
    ctx.fillStyle = (x + y) % 2 ? dark : light;
    ctx.fillRect(x * sq, y * sq, sq, sq);
  }
  if (marks) cgBoard.querySelectorAll("square").forEach((el) => {
    if (!el.cgKey) return;
    const c = squareCorner(el.cgKey, orientation);
    if (el.classList.contains("check")) {
      const g = ctx.createRadialGradient((c.x + 0.5) * sq, (c.y + 0.5) * sq, 0, (c.x + 0.5) * sq, (c.y + 0.5) * sq, sq * 0.7);
      g.addColorStop(0, "rgb(255 0 0)");
      g.addColorStop(1, "rgb(255 0 0 / 0)");
      ctx.fillStyle = g;
    } else ctx.fillStyle = getComputedStyle(el).backgroundColor;
    ctx.fillRect(c.x * sq, c.y * sq, sq, sq);
  });
  const drawn = await Promise.all(pieces.map(async (el) => ({ el, img: await loadPicture(pieceUrl(el)) })));
  let king = null;
  drawn.forEach(({ el, img }) => {
    if (el === skip) { king = img; return; }
    const c = squareCorner(el.cgKey, orientation);
    ctx.drawImage(img, c.x * sq, c.y * sq, sq, sq);
    if (el.classList.contains("black")) shade.getContext("2d").drawImage(img, c.x * sq, c.y * sq, sq, sq);
  });
  return { canvas, shade, king };
}

/* `canvas` redrawn in pencil: its sharp edges inked, its darker parts (softened) hatched (one way,
   then crossed, then crossed again as they darken), in graphite on grainy paper. The parts covered
   by `shade` are darkened first, so black pieces come out dark in every set. */
function pencilled(canvas, shade) {
  const n = canvas.width;
  const ctx = canvas.getContext("2d");
  const image = ctx.getImageData(0, 0, n, n);
  const px = image.data;
  const cover = shade.getContext("2d").getImageData(0, 0, n, n).data;
  const lum = new Float32Array(n * n);
  for (let i = 0; i < n * n; i++) lum[i] = (0.3 * px[4 * i] + 0.59 * px[4 * i + 1] + 0.11 * px[4 * i + 2]) / 255;
  const blur = new Float32Array(n * n);
  for (let y = 1; y < n - 1; y++) for (let x = 1; x < n - 1; x++) {
    let sum = 0;
    for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) sum += lum[(y + j) * n + x + i];
    blur[y * n + x] = sum / 9;
  }
  const spacing = Math.max(4, Math.round(n / 110));
  const random = seededRandom(1505);
  const smooth = (a, b, v) => { const u = clamp01((v - a) / (b - a)); return u * u * (3 - 2 * u); };
  for (let y = 0; y < n; y++) {
    const wobble = Math.round(Math.sin(y * 0.07) * 1.2);
    for (let x = 0; x < n; x++) {
      const i = y * n + x;
      let ink = 0;
      if (x > 1 && y > 1 && x < n - 2 && y < n - 2) {
        const up = i - n, down = i + n;
        const gx = lum[up + 1] + 2 * lum[i + 1] + lum[down + 1] - lum[up - 1] - 2 * lum[i - 1] - lum[down - 1];
        const gy = lum[down - 1] + 2 * lum[down] + lum[down + 1] - lum[up - 1] - 2 * lum[up] - lum[up + 1];
        // Strong enough for the pieces' outlines, too weak for the edges between squares.
        ink = smooth(0.6, 1.5, Math.sqrt(gx * gx + gy * gy));
      }
      const flat = 1 - (blur[i] || lum[i]);
      const tone = flat + (cover[4 * i + 3] / 255) * (Math.min(1, 1.4 * flat + 0.1) - flat);
      const xw = x + wobble;
      const hatch = Math.max(
        tone > 0.3 && (xw + y) % spacing === 0 ? 0.5 : 0,
        tone > 0.5 && ((xw - y) % spacing + spacing) % spacing === 0 ? 0.65 : 0,
        tone > 0.72 && y % spacing === Math.floor(spacing / 2) ? 0.75 : 0,
        // The darkest parts smudged with graphite too.
        0.6 * smooth(0.75, 0.95, tone),
      );
      const a = Math.min(1, Math.max(ink * 0.9, hatch) * (0.8 + 0.2 * random()));
      const paper = 244 + (random() - 0.5) * 12;
      px[4 * i] = paper * (1 - a) + 58 * a;
      px[4 * i + 1] = (paper - 3) * (1 - a) + 60 * a;
      px[4 * i + 2] = (paper - 12) * (1 - a) + 68 * a;
      px[4 * i + 3] = 255;
    }
  }
  ctx.putImageData(image, 0, 0);
  return canvas;
}

/* The squares in the order they're sketched: along each row, back along the next. */
function sketchOrder() {
  return Array.from({ length: 64 }, (_, i) => {
    const row = Math.floor(i / 8), k = i % 8;
    return { col: row % 2 ? 7 - k : k, row, i };
  });
}

/* Manga ink: a white charge builds on the winning king, then in impact frames the board slams in
   as a page of manga, inked in black and white (outlines, solid blacks, screentone dots for its
   middle tones) with focus lines closing on the king, a DON!! and a CHECKMATE caption; then the
   page tears across and the halves slide apart, showing the board in colour. The
   page is drawn once, on a canvas, like Pencil sketch's. Times in ms. */
const INK_MS = 4300;
const INK = { charge: 420, slam: 420, slamFor: 260, sfx: 560, caption: 900, clear: 3100, tear: 3250, torn: 3950 };

/* `canvas` inked: its sharp edges outlined, its darkest parts solid black, its middle tones in
   screentone dots (a 45° screen, bigger dots darker), its light parts white paper; the parts covered
   by `shade` darker first, so black pieces come out black. Then focus lines closing on `focus` (in
   squares), stopping short of it. */
function inked(canvas, shade, focus, random) {
  const n = canvas.width;
  const ctx = canvas.getContext("2d");
  const image = ctx.getImageData(0, 0, n, n);
  const px = image.data;
  const cover = shade.getContext("2d").getImageData(0, 0, n, n).data;
  const lum = new Float32Array(n * n);
  for (let i = 0; i < n * n; i++) lum[i] = (0.3 * px[4 * i] + 0.59 * px[4 * i + 1] + 0.11 * px[4 * i + 2]) / 255;
  const smooth = (a, b, v) => { const u = clamp01((v - a) / (b - a)); return u * u * (3 - 2 * u); };
  const pitch = Math.max(4, n / 85);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const i = y * n + x;
    let edge = 0;
    if (x > 0 && y > 0 && x < n - 1 && y < n - 1) {
      const up = i - n, down = i + n;
      const gx = lum[up + 1] + 2 * lum[i + 1] + lum[down + 1] - lum[up - 1] - 2 * lum[i - 1] - lum[down - 1];
      const gy = lum[down - 1] + 2 * lum[down] + lum[down + 1] - lum[up - 1] - 2 * lum[up] - lum[up + 1];
      edge = smooth(0.55, 1.2, Math.sqrt(gx * gx + gy * gy));
    }
    const flat = 1 - lum[i];
    const tone = flat + (cover[4 * i + 3] / 255) * (Math.min(1, 1.8 * flat + 0.35) - flat);
    // The dot screen: distance to the nearest dot centre, in pitches, on a grid turned 45°.
    const u = (x + y) / (Math.SQRT2 * pitch), v = (x - y) / (Math.SQRT2 * pitch);
    const d = Math.hypot(u - Math.round(u), v - Math.round(v));
    const r = 0.62 * Math.sqrt(smooth(0.22, 0.8, tone));
    const dots = r > 0 ? smooth(r + 0.06, r - 0.06, d) : 0;
    const ink = Math.max(edge, smooth(0.74, 0.8, tone), dots);
    const paper = 255 - 235 * ink;
    px[4 * i] = paper;
    px[4 * i + 1] = paper;
    px[4 * i + 2] = paper - 4 * (1 - ink);
    px[4 * i + 3] = 255;
  }
  ctx.putImageData(image, 0, 0);
  const sq = n / 8, fx = (focus.x + 0.5) * sq, fy = (focus.y + 0.5) * sq;
  ctx.fillStyle = "#141414";
  for (let i = 0; i < 110; i++) {
    const a = random() * 2 * Math.PI, w = (0.002 + 0.006 * random()) * n;
    const inner = sq * (2 + 1.8 * random()), outer = 1.5 * n;
    const c = Math.cos(a), s = Math.sin(a);
    ctx.beginPath();
    ctx.moveTo(fx + inner * c, fy + inner * s);
    ctx.lineTo(fx + outer * c - w * s, fy + outer * s + w * c);
    ctx.lineTo(fx + outer * c + w * s, fy + outer * s - w * c);
    ctx.fill();
  }
  return canvas;
}

/* The two halves of a page torn along the line through `p` (as percentages) running up to the
   right, each a clip-path polygon: the half above and left of it, then the one below and right. */
function tornHalves(p, random) {
  const edge = Array.from({ length: 41 }, (_, i) => {
    const t = -200 + 10 * i, jag = (random() - 0.5) * 2.4;
    return [p.x + t + jag, p.y - t + jag];
  });
  const poly = (corner) => `polygon(${[...edge, corner].map(([x, y]) => `${x.toFixed(2)}% ${y.toFixed(2)}%`).join(", ")})`;
  return [poly([-300, -300]), poly([300, 300])];
}

/* 8-bit: the board crunches down to chunky pixels in a few colours (64, 32, then 16 pixels
   across), then boots up as a Game Boy screen in four greens. On it the winning king hops as a
   sprite among blinking stars, the mated king blinks out like a beaten enemy and a YOU WIN! box
   drops in; then the screen fades out and the board steps back up to colour. Every move is in
   whole screen pixels. The pictures are drawn once, on canvases. Times in ms. */
const PIXEL_MS = 4600;
const PIXEL = {
  crunch: [250, 400, 550], boot: 700, bootFor: 300, box: 950, hops: [1150, 1750, 2350, 2950], hopFor: 440,
  blink: 1300, gone: 2500, burstFor: 500, boxOut: 3500, off: 3700, offFor: 200, back: [3900, 4050, 4200], done: 4350,
};
// The Game Boy's greens, lightest first.
const GAME_BOY = [[155, 188, 15], [139, 172, 15], [48, 98, 48], [15, 56, 15]];
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5].map((v) => (v + 0.5) / 16);
const SCREEN = 128;
const PIXEL_FONT = {
  Y: ["1...1", "1...1", ".1.1.", "..1..", "..1..", "..1..", "..1.."],
  O: [".111.", "1...1", "1...1", "1...1", "1...1", "1...1", ".111."],
  U: ["1...1", "1...1", "1...1", "1...1", "1...1", "1...1", ".111."],
  W: ["1...1", "1...1", "1...1", "1.1.1", "1.1.1", "1.1.1", ".1.1."],
  I: [".111.", "..1..", "..1..", "..1..", "..1..", "..1..", ".111."],
  N: ["1...1", "11..1", "1.1.1", "1.1.1", "1..11", "1...1", "1...1"],
  "!": ["..1..", "..1..", "..1..", "..1..", "..1..", ".....", "..1.."],
  " ": [".....", ".....", ".....", ".....", ".....", ".....", "....."],
};
const PIXEL_STAR = ["...3...", "...3...", "..303..", "3300033", "..303..", "...3...", "...3..."];

/* `canvas` shrunk to `m` pixels wide, halving as it goes so every pixel is an average. */
function shrunk(canvas, m) {
  let from = canvas;
  while (from.width > m) {
    const w = Math.max(m, Math.round(from.width / 2));
    const to = Object.assign(document.createElement("canvas"), { width: w, height: w });
    const ctx = to.getContext("2d");
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(from, 0, 0, w, w);
    from = to;
  }
  return from;
}

/* `canvas`, `m` pixels wide, with each colour cut to four levels. */
function posterised(canvas, m) {
  const small = shrunk(canvas, m);
  const out = Object.assign(document.createElement("canvas"), { width: m, height: m });
  const ctx = out.getContext("2d");
  ctx.drawImage(small, 0, 0);
  const image = ctx.getImageData(0, 0, m, m);
  const px = image.data;
  for (let i = 0; i < px.length; i++) if (i % 4 !== 3) px[i] = Math.round(px[i] / 85) * 85;
  ctx.putImageData(image, 0, 0);
  return out;
}

/* Draws the levels (0 lightest to 3 darkest, -1 clear) as Game Boy greens on `out`. */
function putGreens(out, levels) {
  const ctx = out.getContext("2d");
  const image = ctx.createImageData(out.width, out.height);
  levels.forEach((level, i) => {
    if (level < 0) return;
    image.data.set([...GAME_BOY[level], 255], 4 * i);
  });
  ctx.putImageData(image, 0, 0);
  return out;
}

/* The level of a piece's pixel with lightness `lum`: a black piece dark with light details, a
   white one light, with dithered middle tones and dark lines. */
function pieceLevel(lum, black, x, y) {
  if (black) return lum > 0.65 ? 1 : 3;
  if (lum > 0.72) return 0;
  if (lum > 0.38) return lum - 0.38 > 0.34 * BAYER[(y % 4) * 4 + (x % 4)] ? 1 : 2;
  return 3;
}

/* The board without its kings or highlights (`bare`, any size, with `shade` covering its black
   pieces) as a Game Boy screen SCREEN pixels wide: squares in the middle greens, pieces outlined in
   the darkest, and a dithered glow on the `check` square. */
function gameBoyBoard(bare, shade, check) {
  const n = SCREEN, sq = n / 8;
  const px = shrunk(bare, n).getContext("2d").getImageData(0, 0, n, n).data;
  const cover = shrunk(shade, n).getContext("2d").getImageData(0, 0, n, n).data;
  // Each square's own colour, from near its corner, where no piece reaches.
  const base = Array.from({ length: 64 }, (_, s) => 4 * ((Math.floor(s / 8) * sq + 2) * n + (s % 8) * sq + 2));
  const piece = new Uint8Array(n * n);
  for (let i = 0; i < n * n; i++) {
    const x = i % n, y = Math.floor(i / n);
    const b = base[Math.floor(y / sq) * 8 + Math.floor(x / sq)];
    const off = (Math.abs(px[4 * i] - px[b]) + Math.abs(px[4 * i + 1] - px[b + 1]) + Math.abs(px[4 * i + 2] - px[b + 2])) / 765;
    if (off > 0.1) piece[i] = 1;
  }
  const levels = Array.from({ length: n * n }, (_, i) => {
    const x = i % n, y = Math.floor(i / n);
    const square = (Math.floor(x / sq) + Math.floor(y / sq)) % 2 ? 2 : 1;
    if (!piece[i]) {
      const glow = Math.hypot(x + 0.5 - (check.x + 0.5) * sq, y + 0.5 - (check.y + 0.5) * sq) < 0.47 * sq;
      return glow && (x + y) % 2 ? square + 1 : square;
    }
    const edge = x === 0 || y === 0 || x === n - 1 || y === n - 1 || !piece[i - 1] || !piece[i + 1] || !piece[i - n] || !piece[i + n];
    if (edge) return 3;
    const lum = (0.3 * px[4 * i] + 0.59 * px[4 * i + 1] + 0.11 * px[4 * i + 2]) / 255;
    return pieceLevel(lum, cover[4 * i + 3] > 100, x, y);
  });
  return putGreens(Object.assign(document.createElement("canvas"), { width: n, height: n }), levels);
}

/* A piece's picture `img` as a Game Boy sprite on `out` (one square of the screen), outlined in
   the darkest green, clear around it. */
function gameBoySprite(img, black, out) {
  const n = out.width;
  const big = Object.assign(document.createElement("canvas"), { width: 16 * n, height: 16 * n });
  big.getContext("2d").drawImage(img, 0, 0, 16 * n, 16 * n);
  const px = shrunk(big, n).getContext("2d").getImageData(0, 0, n, n).data;
  const solid = (i) => px[4 * i + 3] > 128;
  const levels = Array.from({ length: n * n }, (_, i) => {
    if (!solid(i)) return -1;
    const x = i % n, y = Math.floor(i / n);
    if (x === 0 || y === 0 || x === n - 1 || y === n - 1 || !solid(i - 1) || !solid(i + 1) || !solid(i - n) || !solid(i + n)) return 3;
    return pieceLevel((0.3 * px[4 * i] + 0.59 * px[4 * i + 1] + 0.11 * px[4 * i + 2]) / 255, black, x, y);
  });
  return putGreens(out, levels);
}

/* A picture from rows of characters (a digit is a level, anything else clear), `scale` pixels to
   a character, drawn on `out` at `x`, `y`. */
function drawRows(out, rows, x, y, scale = 1) {
  const ctx = out.getContext("2d");
  rows.forEach((row, j) => [...row].forEach((ch, i) => {
    if (!/\d/.test(ch)) return;
    ctx.fillStyle = `rgb(${GAME_BOY[Number(ch)]})`;
    ctx.fillRect(x + i * scale, y + j * scale, scale, scale);
  }));
  return out;
}

/* A Game Boy text box saying `text` in the bitmap font, twice size, `w` screen pixels wide. */
function pixelBox(text, w) {
  const h = 26;
  const out = Object.assign(document.createElement("canvas"), { width: w, height: h });
  const ctx = out.getContext("2d");
  const fill = (level, x, y, bw, bh) => { ctx.fillStyle = `rgb(${GAME_BOY[level]})`; ctx.fillRect(x, y, bw, bh); };
  fill(3, 0, 0, w, h);
  fill(2, 1, 1, w - 2, h - 2);
  fill(0, 3, 3, w - 6, h - 6);
  const textW = text.length * 12 - 2;
  [...text].forEach((ch, k) => {
    const x = Math.round((w - textW) / 2) + k * 12;
    drawRows(out, PIXEL_FONT[ch].map((row) => row.replace(/1/g, "2")), x + 1, 7, 2);
    drawRows(out, PIXEL_FONT[ch].map((row) => row.replace(/1/g, "3")), x, 6, 2);
  });
  return out;
}

/* Opacity keyframes showing an element during each of `spans` ([from, to] in ms) and hiding it
   between, switching in a single frame. */
function shownDuring(spans, ms) {
  const frames = [{ opacity: 0 }];
  spans.forEach(([from, to]) => frames.push(
    { opacity: 0, offset: from / ms }, { opacity: 1, offset: from / ms },
    { opacity: 1, offset: to / ms }, { opacity: 0, offset: to / ms },
  ));
  frames.push({ opacity: 0, offset: 1 });
  return frames;
}

/* Bazooka: the winning king pulls a 3D bazooka out of nowhere (it spins in from pointing at the
   camera), a reticle locks onto the mated king, who trembles, and the king fires: muzzle flash,
   back-blast and recoil, a rocket trailing smoke, then a fireball, a shockwave, sparks and impact
   frames. The smoke clears on the mated king with a smoking hole blown through him, scorched round
   its edge, and the bazooka spins away. The hole keeps smoking until the next game. The tube is a
   twelve-sided CSS prism, its faces shaded once for the light. Times in ms; sizes in squares. */
const BAZOOKA_MS = 3600;
const BAZOOKA = {
  draw: 150, drawn: 750, lock: 750, locked: 1150, fire: 1450, flight: 280, recoilFor: 320,
  boom: 700, ring: 450, sparks: 1500, stow: 2700, stowed: 3100, cheer: 3050, smoke: 2000, puffFor: 2400, puffs: 5,
};
const BAZOOKA_TUBE = { length: 1.5, radius: 0.15, back: 0.45, faces: 12 };
const BAZOOKA_HOLE = { x: 50, y: 57, r: 18 };   // in hundredths of the square
const ROCKET_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 40 14">
  <path d="M6 2 L1 0 L3 7 L1 14 L6 12 Z" fill="#555"/>
  <rect x="4" y="4" width="26" height="6" rx="1.5" fill="#6b7a3a"/>
  <rect x="22" y="4" width="2" height="6" fill="#d9b31a"/>
  <path d="M30 4 Q39 4.5 40 7 Q39 9.5 30 10 Z" fill="#b3341f"/>
</svg>`;

/* The tube's faces and end caps in `bazooka`, each face shaded for a light from the top left and
   front, with the tube turned `aim` radians on the screen. */
function bazookaTube(bazooka, aim) {
  const { length, radius, back, faces } = BAZOOKA_TUBE;
  const q = (v) => `${v * 12.5}cqw`;
  const side = 2 * radius * Math.tan(Math.PI / faces) * 1.08;
  // The light in the tube's own frame: its y along the tube's side, z out of the screen.
  const ly = 0.4 * Math.sin(aim) - 0.55 * Math.cos(aim);
  for (let i = 0; i < faces; i++) {
    const a = (i / faces) * 2 * Math.PI;
    const lit = Math.max(0, -Math.sin(a) * ly + 0.73 * Math.cos(a));
    const face = element("bazooka-face", bazooka);
    face.style.cssText = `left: ${q(-back * length)}; top: ${q(-side / 2)}; width: ${q(length)}; height: ${q(side)};
      transform: rotateX(${(a * 180) / Math.PI}deg) translateZ(${q(radius)}); --l: ${(0.35 + 0.8 * lit + (lit > 0.93 ? 0.3 : 0)).toFixed(3)}`;
  }
  [["muzzle", (1 - back) * length], ["rear", -back * length]].forEach(([kind, x]) => {
    const cap = element(`bazooka-cap ${kind}`, bazooka);
    cap.style.cssText = `left: ${q(x - radius)}; top: ${q(-radius)}; width: ${q(2 * radius)}; height: ${q(2 * radius)}`;
  });
}

/* A jagged hole: the square's mask with it cut out, and the scorch round its edge (char, and a
   glowing rim that cools), as CSS image URLs for one square; and `through(l)`, the board's mask
   with the same hole cut through square corner `l`, so the page shows through. */
function bazookaHole(random) {
  const { x, y, r } = BAZOOKA_HOLE;
  const points = Array.from({ length: 18 }, (_, i) => {
    const a = (i / 18) * 2 * Math.PI, d = r * (0.85 + 0.3 * random()) + (i % 2 ? 3 : 0);
    return [x + d * Math.cos(a), y + d * Math.sin(a)];
  });
  const path = (dx = 0, dy = 0) => `M${points.map(([px, py]) => `${(px + dx).toFixed(1)} ${(py + dy).toFixed(1)}`).join(" L")} Z`;
  const hole = path();
  const svg = (body, size = 100) => `url("data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size} ${size}">${body}</svg>`)}")`;
  const outside = `<clipPath id="o"><path clip-rule="evenodd" d="M-10 -10 H110 V110 H-10 Z ${hole}"/></clipPath>`;
  return {
    mask: svg(`<path fill-rule="evenodd" fill="#fff" d="M0 0 H100 V100 H0 Z ${hole}"/>`),
    char: svg(`${outside}<g clip-path="url(#o)"><path d="${hole}" fill="none" stroke="#2a1a0e" stroke-opacity=".55" stroke-width="22" stroke-linejoin="round"/>
      <path d="${hole}" fill="none" stroke="#120a05" stroke-width="9" stroke-linejoin="round"/></g>`),
    ember: svg(`${outside}<g clip-path="url(#o)"><path d="${hole}" fill="none" stroke="#ff8a1a" stroke-width="7" stroke-linejoin="round"/>
      <path d="${hole}" fill="none" stroke="#ffe08a" stroke-width="2.5" stroke-linejoin="round"/></g>`),
    through: (l) => svg(`<path fill-rule="evenodd" fill="#fff" d="M0 0 H800 V800 H0 Z ${path(100 * l.x, 100 * l.y)}"/>`, 800),
  };
}

/* The board drawn once, off the main show, at about its size in device pixels (between `min` and
   `max`): `render(painted, n)`, given paintBoard's result, returns canvases by CSS variable name,
   each set on `root` as an image URL. Returns a handle that frees them. */
function drawnArt(name, root, { cgBoard, pieces, orientation }, render, { skip, marks, min = 360, max = 640 } = {}) {
  const urls = [];
  let cancelled = false;
  (async () => {
    const n = Math.round(Math.min(max, Math.max(min, cgBoard.clientWidth * devicePixelRatio)));
    const painted = await paintBoard(n, { cgBoard, pieces, orientation, skip, marks });
    const canvases = Object.entries(await render(painted, n));
    const blobs = await Promise.all(canvases.map(([, canvas]) => new Promise((resolve) => canvas.toBlob(resolve))));
    if (cancelled) return;
    canvases.forEach(([variable], i) => {
      urls.push(URL.createObjectURL(blobs[i]));
      root.style.setProperty(variable, `url(${urls[i]})`);
    });
  })().catch((err) => console.warn(`${name}:`, err));
  return {
    cancel() { cancelled = true; urls.forEach((url) => URL.revokeObjectURL(url)); },
    pause() {}, currentTime: 0, endTime: 0,
  };
}

/* The corner square (as {x, y} in squares) furthest from the nearer of `squares`. */
function clearCorner(...squares) {
  const corners = [{ x: 0, y: 0 }, { x: 7, y: 0 }, { x: 0, y: 7 }, { x: 7, y: 7 }];
  const room = (c) => Math.min(...squares.map((s) => Math.hypot(c.x - s.x, c.y - s.y)));
  return corners.reduce((best, c) => (room(c) > room(best) ? c : best));
}

/* Luminance (0 to 1) of every pixel of image data `px`, `n` pixels square. */
function luminance(px, n) {
  const lum = new Float32Array(n * n);
  for (let i = 0; i < n * n; i++) lum[i] = (0.3 * px[4 * i] + 0.59 * px[4 * i + 1] + 0.11 * px[4 * i + 2]) / 255;
  return lum;
}

/* How sharp an edge is at pixel `i` (the Sobel gradient of `lum`), or 0 on the image's border. */
function edgeAt(lum, n, i) {
  const x = i % n, y = (i - x) / n;
  if (x < 1 || y < 1 || x > n - 2 || y > n - 2) return 0;
  const up = i - n, down = i + n;
  const gx = lum[up + 1] + 2 * lum[i + 1] + lum[down + 1] - lum[up - 1] - 2 * lum[i - 1] - lum[down - 1];
  const gy = lum[down - 1] + 2 * lum[down] + lum[down + 1] - lum[up - 1] - 2 * lum[up] - lum[up + 1];
  return Math.sqrt(gx * gx + gy * gy);
}

const smoothstep = (a, b, v) => { const u = clamp01((v - a) / (b - a)); return u * u * (3 - 2 * u); };

/* Woodcut: a sheet of paper is laid on the board and a roller inks it across, printing the board as
   a woodblock print (black, in carved wavy lines, thicker where darker); then the winning king is
   stamped on in red from a second block, a red seal (勝, victory) is stamped in a clear corner, and
   the print is peeled up off the board. Times in ms. */
const WOODCUT_MS = 5400;
const WOODCUT = { lay: 0, layFor: 350, roll: 400, rollFor: 1200, king: 1850, seal: 2400, peel: 3900, peelFor: 900 };
const WOODCUT_INK = [29, 24, 19];
const WOODCUT_RED = [196, 48, 38];
const WOODCUT_PAPER = [240, 230, 208];

/* The board, `canvas`, carved as a woodblock: two plates, black (on paper) and red (the parts under
   `kingMask`, on nothing). Its sharp edges are cut as outlines, its tones as wavy lines that thicken
   as they darken until they merge into solid black, the parts under `shade` darker first; the black
   has a grain, and a border is cut round the block. */
function woodcut(canvas, shade, kingMask) {
  const n = canvas.width;
  const px = canvas.getContext("2d").getImageData(0, 0, n, n).data;
  const cover = shade.getContext("2d").getImageData(0, 0, n, n).data;
  const king = kingMask.getContext("2d").getImageData(0, 0, n, n).data;
  const lum = luminance(px, n);
  const black = new ImageData(n, n), red = new ImageData(n, n);
  const random = seededRandom(1760);
  const pitch = Math.max(3.5, n / 95), wave = n / 5.5, border = Math.round(n * 0.014);
  for (let i = 0; i < n * n; i++) {
    const x = i % n, y = (i - x) / n;
    const flat = 1 - lum[i];
    const tone = flat + (cover[4 * i + 3] / 255) * (Math.min(1, 1.8 * flat + 0.35) - flat);
    // The carved lines: distance from the nearest line's middle (0) to halfway between lines (1).
    const s = y + 0.55 * pitch * Math.sin((2 * Math.PI * x) / wave + y / (3 * wave));
    const d = Math.abs((s / pitch) % 1 - 0.5) * 2;
    const width = Math.pow(clamp01((tone - 0.2) / 0.6), 0.8);
    const lines = width > 0 ? smoothstep(width + 1.2 / pitch, width - 1.2 / pitch, d) : 0;
    const edge = smoothstep(0.6, 1.4, edgeAt(lum, n, i));
    const frame = x < border || y < border || x >= n - border || y >= n - border ? 1 : 0;
    const grain = 0.93 + 0.07 * Math.sin(x * 0.9 + 4 * Math.sin(y * 0.045)) * Math.sin(y * 0.21) + 0.05 * random();
    const ink = Math.min(1, Math.max(edge, lines, smoothstep(0.78, 0.84, tone), frame) * Math.min(1, grain));
    const inKing = king[4 * i + 3] > 100 && !frame;
    const o = 4 * i;
    for (let c = 0; c < 3; c++) {
      const paper = WOODCUT_PAPER[c] - 6 * random();
      black.data[o + c] = inKing ? paper : paper + (WOODCUT_INK[c] - paper) * ink;
      red.data[o + c] = WOODCUT_RED[c];
    }
    black.data[o + 3] = 255;
    red.data[o + 3] = inKing ? 255 * ink : 0;
  }
  const plate = (image) => {
    const out = Object.assign(document.createElement("canvas"), { width: n, height: n });
    out.getContext("2d").putImageData(image, 0, 0);
    return out;
  };
  return { black: plate(black), red: plate(red) };
}

/* Blueprint: a scan line sweeps across, leaving the board drawn as a blueprint (white lines on
   mottled blue, on a grid); then, as if drafted by hand, a centre-marked ring round the winning king,
   a dimension line between the kings marked CHECKMATE and a title block in a clear corner. Then the
   scan line sweeps back, wiping it. The sweeps slide a window one way and its contents the other, so
   only transforms move. Times in ms. */
const BLUEPRINT_MS = 5600;
const BLUEPRINT = { scan: 150, scanFor: 1100, ring: 1350, ringFor: 500, dim: 1900, dimFor: 550, title: 2500, titleFor: 450, text: 300, wipe: 4400, wipeFor: 900 };
const BLUEPRINT_PAPER = [24, 70, 138];
const BLUEPRINT_INK = [228, 240, 255];

/* `canvas` redrawn as a blueprint: its pieces' outlines (but not the edges between squares) in
   white, the black pieces (under `shade`) tinted, on blue paper, the dark squares a shade darker,
   with a grid of squares and quarter squares and a double border. */
function blueprint(canvas, shade) {
  const n = canvas.width;
  const ctx = canvas.getContext("2d");
  const image = ctx.getImageData(0, 0, n, n);
  const px = image.data;
  const cover = shade.getContext("2d").getImageData(0, 0, n, n).data;
  const lum = luminance(px, n);
  const random = seededRandom(1842);
  const sq = n / 8;
  for (let i = 0; i < n * n; i++) {
    const x = i % n, y = (i - x) / n;
    const dark = (Math.floor(x / sq) + Math.floor(y / sq)) % 2;
    const mottle = 7 * Math.sin(x * 0.013 + 2 * Math.sin(y * 0.009)) * Math.sin(y * 0.011) + 6 * (random() - 0.5);
    const line = Math.max(0.95 * smoothstep(1.4, 2.4, edgeAt(lum, n, i)), (0.5 * cover[4 * i + 3]) / 255);
    for (let c = 0; c < 3; c++) {
      const paper = BLUEPRINT_PAPER[c] * (dark ? 0.86 : 1) + mottle;
      px[4 * i + c] = paper + (BLUEPRINT_INK[c] - paper) * line;
    }
    px[4 * i + 3] = 255;
  }
  ctx.putImageData(image, 0, 0);
  const w = Math.max(1, n / 420);
  const grid = (step, skip, alpha, width) => {
    ctx.strokeStyle = `rgb(228 240 255 / ${alpha})`;
    ctx.lineWidth = width;
    ctx.beginPath();
    for (let j = 1; j * step < n - 1; j++) {
      if (skip && j % skip === 0) continue;
      const v = j * step;
      ctx.moveTo(v, 0); ctx.lineTo(v, n); ctx.moveTo(0, v); ctx.lineTo(n, v);
    }
    ctx.stroke();
  };
  grid(sq / 4, 4, 0.13, 0.8 * w);
  grid(sq, 0, 0.45, w);
  ctx.strokeStyle = "rgb(228 240 255 / .85)";
  ctx.lineWidth = 2 * w;
  ctx.strokeRect(3 * w, 3 * w, n - 6 * w, n - 6 * w);
  ctx.lineWidth = w;
  ctx.strokeRect(7 * w, 7 * w, n - 14 * w, n - 14 * w);
  return canvas;
}

/* Stained glass: the squares flip round one by one, from the winning king outwards, into the panes
   of a leaded stained-glass window (the squares in jewel colours, each cut in two; the pieces in
   clear, smoky and, for the winning king, golden glass). Then sunlight comes on through it, rays
   streaming down and the king's pane glowing, and the panes flip back. Times in ms. */
const STAINED_MS = 5600;
const STAINED = { flip: 100, flipFor: 420, wave: 95, light: 1500, lightFor: 700, dark: 3900, darkFor: 400, out: 4100, outWave: 55 };
const GLASS = {
  light: [[236, 186, 74], [226, 160, 60], [242, 208, 118]],
  dark: [[30, 72, 165], [158, 28, 42], [22, 112, 72], [92, 40, 135]],
  white: [246, 240, 214], black: [62, 34, 84], king: [255, 196, 36], lead: [26, 24, 28],
};

/* `canvas` remade as a stained-glass window: lead along the squares' edges and the pieces'
   outlines, and across each square once (round the pieces); the glass's colour set by what it is,
   each piece of it a little lighter or darker, mottled, and brighter in the middle of its square.
   The pieces are found by being white (white pieces), under `shade` (black ones) or under `kingMask`. */
function stainedGlass(canvas, shade, kingMask) {
  const n = canvas.width;
  const ctx = canvas.getContext("2d");
  const image = ctx.getImageData(0, 0, n, n);
  const px = image.data;
  const cover = shade.getContext("2d").getImageData(0, 0, n, n).data;
  const king = kingMask.getContext("2d").getImageData(0, 0, n, n).data;
  const lum = luminance(px, n);
  const random = seededRandom(1248);
  const sq = n / 8, lead = Math.max(2.5, n / 100);
  const cuts = Array.from({ length: 64 }, () => {
    const a = random() * Math.PI, cx = 0.3 + 0.4 * random(), cy = 0.3 + 0.4 * random();
    return {
      nx: Math.cos(a), ny: Math.sin(a), d: cx * Math.cos(a) + cy * Math.sin(a),
      shades: [0.82 + 0.3 * random(), 0.82 + 0.3 * random()], pick: random(),
    };
  });
  for (let i = 0; i < n * n; i++) {
    const x = i % n, y = (i - x) / n;
    const col = Math.min(7, Math.floor(x / sq)), row = Math.min(7, Math.floor(y / sq));
    const fx = x / sq - col, fy = y / sq - row;
    const cut = cuts[row * 8 + col];
    const side = fx * cut.nx + fy * cut.ny - cut.d;
    const kind = king[4 * i + 3] > 100 ? "king" : cover[4 * i + 3] > 100 ? "black" : lum[i] > 0.93 ? "white" : null;
    const border = Math.min(fx, 1 - fx, fy, 1 - fy) * sq;
    const leadAmt = Math.max(
      smoothstep(lead / 2 + 1, lead / 2, border),
      kind ? 0 : smoothstep(lead * 0.4 + 1, lead * 0.4, Math.abs(side) * sq),
      smoothstep(0.9, 1.6, edgeAt(lum, n, i)),
    );
    const dark = (col + row) % 2;
    const palette = dark ? GLASS.dark : GLASS.light;
    const glass = kind ? GLASS[kind] : palette[Math.floor(cut.pick * palette.length)];
    const bulge = 1.15 - 0.35 * Math.hypot(fx - 0.5, fy - 0.5);
    const mottle = 1 + 0.07 * Math.sin(x * 0.05 + 3 * Math.sin(y * 0.03)) * Math.sin(y * 0.045 + x * 0.01) + 0.05 * (random() - 0.5);
    const tint = (kind ? 1 : cut.shades[side > 0 ? 1 : 0]) * bulge * mottle;
    for (let c = 0; c < 3; c++) px[4 * i + c] = Math.min(255, glass[c] * tint) * (1 - leadAmt) + GLASS.lead[c] * leadAmt;
    px[4 * i + 3] = 255;
  }
  ctx.putImageData(image, 0, 0);
  return canvas;
}

/* Halftone: the board is run through a four-colour press. Paper covers it; the yellow, magenta,
   cyan and black plates (dot screens at their own angles) print one after another, out of register,
   then snap into register with a jolt, and the winning king shouts CHECKMATE! in a pop-art speech
   bubble placed clear of the mated king. Then the plates slide apart and fade. The plates
   multiply over the paper, as inks do. Times in ms. */
const HALFTONE_MS = 5200;
const HALFTONE = { paper: 0, paperFor: 220, plates: [250, 550, 850, 1150], slam: 90, register: 1550, registerFor: 160, bubble: 1800, bubbleFor: 350, pop: 3700, split: 3800, splitFor: 700 };
const HALFTONE_INKS = [
  { name: "yellow", angle: 0, colour: [255, 236, 0], off: [-1.6, 1.1] },
  { name: "magenta", angle: 75, colour: [232, 0, 128], off: [1.3, 1.4] },
  { name: "cyan", angle: 15, colour: [0, 166, 228], off: [-1.2, -1.3] },
  { name: "black", angle: 45, colour: [30, 28, 30], off: [1.5, -1] },
];

/* `canvas` separated into four halftone plates, one per ink in HALFTONE_INKS: the ink's colour,
   in dots on its own screen angle, bigger where there's more of it. Under `shade` there's more black,
   so black pieces print black in every set. */
function halftonePlates(canvas, shade) {
  const n = canvas.width;
  const px = canvas.getContext("2d").getImageData(0, 0, n, n).data;
  const cover = shade.getContext("2d").getImageData(0, 0, n, n).data;
  const pitch = Math.max(5, n / 62), aa = 0.7 / pitch;
  const screens = HALFTONE_INKS.map(({ angle }) => ({ cos: Math.cos((angle * Math.PI) / 180), sin: Math.sin((angle * Math.PI) / 180) }));
  const plates = HALFTONE_INKS.map(() => new ImageData(n, n));
  for (let i = 0; i < n * n; i++) {
    const x = i % n, y = (i - x) / n;
    const r = px[4 * i] / 255, g = px[4 * i + 1] / 255, b = px[4 * i + 2] / 255;
    const k = Math.max(1 - Math.max(r, g, b), (0.9 * cover[4 * i + 3]) / 255);
    const rest = 1 - k || 1;
    const amounts = [(1 - b - k) / rest, (1 - g - k) / rest, (1 - r - k) / rest, k];
    plates.forEach((plate, p) => {
      const { cos, sin } = screens[p];
      const u = (x * cos + y * sin) / pitch, v = (y * cos - x * sin) / pitch;
      const d = Math.hypot(u - Math.round(u), v - Math.round(v));
      const radius = 0.72 * Math.sqrt(clamp01(amounts[p]));
      const ink = radius > 0 ? smoothstep(radius + aa, radius - aa, d) : 0;
      const [cr, cg, cb] = HALFTONE_INKS[p].colour;
      plate.data[4 * i] = cr;
      plate.data[4 * i + 1] = cg;
      plate.data[4 * i + 2] = cb;
      plate.data[4 * i + 3] = 255 * ink;
    });
  }
  return plates.map((plate) => {
    const out = Object.assign(document.createElement("canvas"), { width: n, height: n });
    out.getContext("2d").putImageData(plate, 0, 0);
    return out;
  });
}

/* Super cut-in: a fighting game's super move. The scene darkens with a flash on the winning king;
   a slanted banner slashes in from the side, speed lines streaming through it behind a close-up of
   the king and CHECKMATE; a shine sweeps it; it snaps shut, and the blow lands
   in impact frames and a jolt. Times in ms. */
const CUTIN_MS = 3400;
const CUTIN = { open: 120, opened: 340, words: 420, shine: 800, shut: 2150, shutFor: 140, hit: 2320, clear: 2900 };
const CUTIN_LINES_LOOP = 380;

/* Speed lines on a canvas `w` by `h` CSS pixels, twice over side by side, so sliding it one
   width to the left loops. */
function speedLines(w, h, random) {
  const canvas = document.createElement("canvas");
  const dpr = Math.min(2, devicePixelRatio);
  canvas.width = Math.round(2 * w * dpr);
  canvas.height = Math.round(h * dpr);
  const ctx = canvas.getContext("2d");
  ctx.scale(dpr, dpr);
  for (let i = 0; i < 80; i++) {
    const x = random() * w, y = random() * h, len = w * (0.08 + 0.3 * random()), thick = 0.4 + 0.012 * h * random() ** 2;
    ctx.fillStyle = `rgb(255 ${220 + 35 * random()} ${170 + 85 * random()} / ${0.15 + 0.45 * random()})`;
    for (const dx of [-w, 0, w]) ctx.fillRect(x + dx, y - thick / 2, len, thick);
  }
  return canvas;
}

/* Manga panels: the board is cut into three slanted comic panels on a white page, which spring
   apart; each camera pushes in, in turn, on its subject: the mating piece (with speed lines along
   its move and a DON!), the mated king (in screentone and gloom, with a start: !?), the winning king
   (focus lines and a CHECKMATE! balloon). Then they pull back, close up and fade into the board.
   Each close-up is laid out at full size and shrunk to start, so it stays sharp. Positions in
   squares, times in ms. */
const MANGA_MS = 5000;
const MANGA = { split: 260, shots: [250, 900, 1550], zoomFor: 380, back: 3900, backFor: 450, close: 4350, fade: 4500 };
const MANGA_ZOOM = [2.6, 2.4, 2.1];
const MANGA_BORDER = 0.09;

/* The panels' outlines: a wide upper tier split by a slanted divider, over a slanted gutter, the
   lower tier, all within a margin of the board's edge. */
function mangaPanels() {
  const m = 0.2, g = 0.16;
  const tier = (x, side) => 4.05 - 0.075 * x + side * g;
  const divider = (y, side) => 5 - 0.15 * y + side * g;
  const meet = (s, t) => {
    const x = (5 - 0.15 * (4.05 + t * g) + s * g) / (1 - 0.15 * 0.075);
    return [x, tier(x, t)];
  };
  return [
    [[m, m], [divider(m, -1), m], meet(-1, -1), [m, tier(m, -1)]],
    [[divider(m, 1), m], [8 - m, m], [8 - m, tier(8 - m, -1)], meet(1, -1)],
    [[m, tier(m, 1)], [8 - m, tier(8 - m, 1)], [8 - m, 8 - m], [m, 8 - m]],
  ];
}

/* The convex polygon `poly` with each edge moved `d` inwards. */
function insetPolygon(poly, d) {
  const n = poly.length;
  const cx = poly.reduce((s, p) => s + p[0], 0) / n, cy = poly.reduce((s, p) => s + p[1], 0) / n;
  const lines = poly.map((a, i) => {
    const b = poly[(i + 1) % n];
    let nx = a[1] - b[1], ny = b[0] - a[0];
    const len = Math.hypot(nx, ny);
    nx /= len;
    ny /= len;
    if (nx * (cx - a[0]) + ny * (cy - a[1]) < 0) { nx = -nx; ny = -ny; }
    return { nx, ny, c: nx * a[0] + ny * a[1] + d };
  });
  return lines.map((l, i) => {
    const k = lines[(i + n - 1) % n];
    const det = k.nx * l.ny - k.ny * l.nx;
    return [(k.c * l.ny - k.ny * l.c) / det, (k.nx * l.c - k.c * l.nx) / det];
  });
}

/* A jagged shout balloon's outline, in a box from -1 to 1 each way. */
function shoutOutline(random) {
  return Array.from({ length: 26 }, (_, i) => {
    const a = (i / 26) * 2 * Math.PI;
    const r = i % 2 ? 0.78 + 0.06 * random() : 0.98 + 0.08 * random();
    return `${(r * Math.cos(a)).toFixed(3)},${(r * Math.sin(a)).toFixed(3)}`;
  }).join(" ");
}

/* Paint splash: a glob of paint in the winner's colour flies from the winning king and splats on
   the mated king with a jolt, spattering smaller splats across the board; drips run down from them,
   then the paint slides away down the board and fades. Each splat is painted once on a canvas
   (body, spikes, droplets, a shadow so white paint shows on light squares, gloss); only it and its
   drips move. Positions in squares, times in ms. */
const SPLASH_MS = 4700;
const SPLASH = { throw: 200, lands: 620, spatter: 60, spatterFor: 200, drip: 300, dripFor: 1700, drain: 2700, fade: 3700, gone: 4400 };
const SPLASH_PAINT = { white: "#fdfcf8", black: "#1b1a22" };
const SPLAT_BODY = 0.21; // a splat's body's radius, as a share of its canvas

/* A paint splat on a square canvas `px` wide: a wobbly body two fifths of it across, spikes and
   droplets flung out round it. Returns the canvas and where its drips start, in fractions of its
   width from its centre. */
function paintSplat(px, colour, random) {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = px;
  const ctx = canvas.getContext("2d");
  const c = px / 2, r = px * SPLAT_BODY;
  const body = new Path2D();
  const k = [0, 1, 2].map(() => random() * 2 * Math.PI);
  for (let i = 0; i <= 60; i++) {
    const a = (i / 60) * 2 * Math.PI;
    const rr = r * (1 + 0.12 * Math.sin(3 * a + k[0]) + 0.08 * Math.sin(5 * a + k[1]) + 0.05 * Math.sin(8 * a + k[2]));
    body.lineTo(c + rr * Math.cos(a), c + rr * Math.sin(a));
  }
  body.closePath();
  const path = new Path2D(body);
  for (let i = 0; i < 10; i++) {
    const a = random() * 2 * Math.PI, len = r * (0.3 + 0.55 * random()), w = r * (0.1 + 0.14 * random());
    const mid = r * 0.85 + len / 2;
    path.moveTo(c + mid * Math.cos(a) + (len / 2) * Math.cos(a), c + mid * Math.sin(a) + (len / 2) * Math.sin(a));
    path.ellipse(c + mid * Math.cos(a), c + mid * Math.sin(a), len / 2, w, a, 0, 2 * Math.PI);
    const tip = r * 0.85 + len + w * 1.3;
    path.moveTo(c + tip * Math.cos(a) + w * 0.9, c + tip * Math.sin(a));
    path.arc(c + tip * Math.cos(a), c + tip * Math.sin(a), w * 0.9, 0, 2 * Math.PI);
  }
  for (let i = 0; i < 14; i++) {
    const a = random() * 2 * Math.PI, d = r * (1.3 + 0.75 * random()), s = r * (0.03 + 0.09 * random());
    path.moveTo(c + d * Math.cos(a) + s, c + d * Math.sin(a));
    path.arc(c + d * Math.cos(a), c + d * Math.sin(a), s, 0, 2 * Math.PI);
  }
  ctx.save();
  ctx.shadowColor = "rgb(0 0 0 / .6)";
  ctx.shadowBlur = px * 0.012;
  ctx.shadowOffsetY = px * 0.005;
  ctx.fillStyle = colour;
  ctx.fill(path);
  ctx.restore();
  ctx.save();
  ctx.clip(body);
  const rim = ctx.createRadialGradient(c, c, r * 0.6, c, c, r * 1.15);
  rim.addColorStop(0, "rgb(0 0 0 / 0)");
  rim.addColorStop(1, "rgb(0 0 0 / .12)");
  ctx.fillStyle = rim;
  ctx.fillRect(0, 0, px, px);
  const gloss = ctx.createRadialGradient(c - r * 0.35, c - r * 0.4, 0, c - r * 0.35, c - r * 0.4, r * 0.9);
  gloss.addColorStop(0, "rgb(255 255 255 / .38)");
  gloss.addColorStop(1, "rgb(255 255 255 / 0)");
  ctx.fillStyle = gloss;
  ctx.fillRect(0, 0, px, px);
  ctx.fillStyle = "rgb(255 255 255 / .75)";
  ctx.beginPath();
  ctx.ellipse(c - r * 0.42, c - r * 0.5, r * 0.16, r * 0.07, -0.6, 0, 2 * Math.PI);
  ctx.fill();
  ctx.restore();
  const drips = Array.from({ length: 2 + Math.floor(random() * 3) }, () => {
    const x = (random() - 0.5) * 1.3 * SPLAT_BODY;
    return { x, y: Math.sqrt(SPLAT_BODY ** 2 - x * x) * 0.8, w: 0.03 + 0.03 * random(), len: 0.2 + 0.35 * random() };
  });
  return { canvas, drips };
}

/* Rubik's ranks: the board as a puzzle of 64 cubies on the Standees stage, the board on their
   tops and stickers on their other faces. Ranks and files twist about their own length, and 4×4
   blocks twist flat, carrying their squares round; once scrambled, the moves are undone in
   reverse, each snapping home, and the camera slams down on the solved board. A cubie's transform
   is the list of the moves that touched it, the newest first (each a turn about a line in the
   world), so a move is only an angle changing, in a few eased keyframes. Times in ms, places in
   squares, the cubies' centres half a square below the board. */
const RUBIK = { whip: 160, tilted: 1000, turn: 900, turnFor: 480, turnGap: 110, hold: 600, undoFor: 360, undoGap: 70, settle: 350, slam: 650 };
const RUBIK_LOOK = { tilt: 42, orbit: [-22, 14], zoom: [0.8, 0.84] };
const RUBIK_SNAP = "cubic-bezier(.3, 1.35, .55, 1)";
// A flat twist lifts its block this high (in squares) to spin it, over this share of the move each way.
const RUBIK_LIFT = 0.4;
const RUBIK_LIFT_FOR = 0.22;

/* The scramble, from where the kings stand: each move a twist of a rank (axis "x") or file ("y")
   about its own length, or of a block flat on the board ("z"), by `angle` degrees. */
function rubikMoves(king, loser) {
  const quadrant = (p) => ({ x0: p.x < 4 ? 0 : 4, y0: p.y < 4 ? 0 : 4, size: 4 });
  return [
    { axis: "x", line: king.y, angle: 90 },
    { axis: "y", line: loser.x, angle: -180 },
    { axis: "z", ...quadrant(king), angle: 90 },
    { axis: "x", line: (king.y + 3) % 8, angle: -90 },
    { axis: "z", x0: 2, y0: 2, size: 4, angle: 180 },
    { axis: "y", line: king.x, angle: 90 },
  ];
}

/* The cubies' turns: for each cubie (by its home col, row), the moves that touched it, as
   { index, pivot } with the pivot (a point on the move's axis) relative to its home centre. */
function rubikTurns(moves) {
  const at = Array.from({ length: 64 }, (_, i) => ({ x: (i % 8) + 0.5, y: Math.floor(i / 8) + 0.5 }));
  const turns = at.map(() => []);
  moves.forEach((move, index) => {
    at.forEach((c, i) => {
      const home = { x: (i % 8) + 0.5, y: Math.floor(i / 8) + 0.5 };
      if (move.axis === "x" || move.axis === "y") {
        if (Math.floor(move.axis === "x" ? c.y : c.x) !== move.line) return;
        turns[i].push({ index, pivot: { x: c.x - home.x, y: c.y - home.y } });
        return;
      }
      if (c.x < move.x0 || c.x > move.x0 + move.size || c.y < move.y0 || c.y > move.y0 + move.size) return;
      const p = { x: move.x0 + move.size / 2, y: move.y0 + move.size / 2 };
      turns[i].push({ index, pivot: { x: p.x - home.x, y: p.y - home.y } });
      const a = (move.angle * Math.PI) / 180, dx = c.x - p.x, dy = c.y - p.y;
      at[i] = { x: Math.round(2 * (p.x + dx * Math.cos(a) - dy * Math.sin(a))) / 2, y: Math.round(2 * (p.y + dx * Math.sin(a) + dy * Math.cos(a))) / 2 };
    });
  });
  return turns;
}

/* Thick pieces: every piece pops up off the tilted board as a thick cut-out (SLAB_LAYERS copies of
   its picture, the inner ones filled in flat, stacked SLAB_DEPTH squares deep), turns to face the camera
   and spins, showing its edges; the winning king highest, twice round. The mated king tumbles over
   onto its face. Then they land, from the far side in to the king, flatten back into pictures, and
   the camera slams down, the mated king flipping back over as it does. Times in ms, heights and
   depths in squares. */
const SLAB_MS = 4300;
const SLAB = {
  whip: 160, tilted: 900, drift: 2900, flat: 3600,
  pop: 250, popStep: 45, popFor: 500, spinFrom: 150, land: 2150, landStep: 35, landFor: 450, thinFor: 350,
  tumbleFor: 800, flipBack: 2950, flipBackFor: 500,
};
const SLAB_LOOK = { tilt: 42, orbit: [-16, 14], zoom: [1.2, 1.3] };
const SLAB_LAYERS = 16;
const SLAB_KING_LAYERS = 40; // it grows most, so needs more to stay solid edge-on
const SLAB_DEPTH = 0.24;
const SLAB_KING = 2.2;
const SLAB_MIN_DEPTH = 0.02; // a scale of 0 can't be drawn

/* Piece `p`'s height off the floor at `t`, and its transform, with the camera `c`. `p` = { up, down,
   height, grow, turns, mated }. It grows by `grow` as it pops, so it seems to leap at the camera;
   its depth (a scale of the stacked layers) grows too, and shrinks once it has landed. */
function slabPose(t, p, c) {
  const up = clamp01((t - p.up) / SLAB.popFor);
  const depth = Math.max(SLAB_MIN_DEPTH,
    easeOutCubic(up) * (1 - easeInOutSine(clamp01((t - p.down - SLAB.landFor) / SLAB.thinFor))));
  const rest = (SLAB_DEPTH / 2) * depth; // the slab's half-depth, so it lies on the floor
  const z = (h) => `translateZ(${(h + rest) * 12.5}cqw)`;
  const size = (k) => { const g = 1 + p.grow * k; return `scale3d(${g}, ${g}, ${g * depth})`; };
  if (p.mated) {
    const fall = clamp01((t - p.up) / SLAB.tumbleFor);
    const back = clamp01((t - SLAB.flipBack) / SLAB.flipBackFor);
    const h = 0.7 * Math.sin(Math.PI * fall) + 0.6 * Math.sin(Math.PI * back);
    const flip = 540 * easeOutCubic(fall) + 180 * easeInOutSine(back);
    return { h, transform: `${z(h)} rotateX(${flip}deg) ${size(Math.sin(Math.PI * fall))}` };
  }
  const down = easeInOutCubic(clamp01((t - p.down) / SLAB.landFor));
  const air = easeOutBack(up) * (1 - down);
  const h = p.height * air;
  const stand = easeInOutSine(up) * (1 - down);
  const spin = p.turns * 360 * easeInOutSine(clamp01((t - p.up - SLAB.spinFrom) / (p.down - p.up - SLAB.spinFrom)));
  return {
    h, transform: `${z(h)} rotateZ(${-c.orbit * stand}deg) rotateX(${-c.tilt * stand}deg) rotateY(${spin}deg) ${size(air)}`,
  };
}

/* Flip panels: the board as a stadium's card stunt. Under a gentle tilt, each square flips over like
   a panel, in a wave out from the winning king, and together their backs show one giant winning
   king on a gold sunburst. After a beat they flip on round, back to the board, in a wave from the
   far side in to the king, and the camera slams flat. Panels darken as they turn edge-on. Times in
   ms. */
const PANEL_MS = 6000;
const PANEL = {
  whip: 160, tilted: 1000, drift: 4700, flat: 5400, out: 400, outStep: 90, back: 3600, backStep: 70, flipFor: 700,
};
const PANEL_LOOK = { tilt: 28, orbit: [-10, 8], zoom: [1, 1] };
const PANEL_LIFT = 0.25; // how far a panel rises off the board as it flips, in squares

// easeOutBack as a CSS easing, so the flips run as a few keyframes the browser can play itself.
const BACK_OUT = "cubic-bezier(.34, 1.56, .64, 1)";
// When a panel is edge-on, as a fraction of a flip: where BACK_OUT reaches .5 (about .23).
const PANEL_EDGE = 0.23;

/* Panel `panel`'s flips, its lift as it flips, and its faces' shading (`shades`, an overlay on each
   face, darkest edge-on), as keyframes: few and eased rather than sampled, as 64 panels with many
   keyframes each take seconds to set up on a phone. `p` = { out, back }, when its flips start. */
function panelAnimations(panel, shades, p) {
  const ms = PANEL_MS, at = (t) => t / ms;
  const flip = (from, to, start) => [
    { transform: `rotateY(${from}deg)`, offset: at(start), easing: BACK_OUT },
    { transform: `rotateY(${to}deg)`, offset: at(start + PANEL.flipFor) },
  ];
  const lift = (start) => [
    { translate: "0 0 0", offset: at(start), easing: "ease-out" },
    { translate: `0 0 ${PANEL_LIFT * 12.5}cqw`, offset: at(start + PANEL.flipFor / 2), easing: "ease-in" },
    { translate: "0 0 0", offset: at(start + PANEL.flipFor) },
  ];
  const shade = (start) => [
    { opacity: 0, offset: at(start), easing: "ease-in" },
    { opacity: 0.6, offset: at(start + PANEL_EDGE * PANEL.flipFor), easing: "ease-out" },
    { opacity: 0, offset: at(start + 0.55 * PANEL.flipFor) },
  ];
  const timing = { duration: ms };
  // Held to the end: a missing last keyframe would turn the panel from 360° back to none, again.
  return [
    panel.animate([...flip(0, 180, p.out), ...flip(180, 360, p.back), { transform: "rotateY(360deg)", offset: 1 }], timing),
    panel.animate([...lift(p.out), ...lift(p.back)], timing),
    ...shades.map((el) => el.animate([...shade(p.out), ...shade(p.back)], timing)),
  ];
}

/* Rubber stamp: a big wooden CSS 3D stamp swings in on an arc from above the board and slams
   straight down on it (a squash, a shake), then swings straight back up and away, leaving CHECKMATE
   stamped across the board in translucent red ink (multiplied, so the pieces show through), which
   dries a little lighter and fades. Times in ms; sizes in hundredths of the board (cqw), z towards
   the camera. */
const STAMP_MS = 10000;
const STAMP = { hit: 250, squash: 300, lift: 360, gone: 700, fade: 9000, cheer: 750 };
const STAMP_ANGLE = -9;                          // the impression's turn, in degrees
const STAMP_PAD = { w: 80, h: 30, d: 2 };        // the rubber
const STAMP_BLOCK = { w: 85, h: 35, d: 8.5 };    // the wooden block, on the rubber
const STAMP_HANDLE = { r: 4.2, length: 13, faces: 10 };
const STAMP_KNOB = { r: 8.5, squash: 0.8, discs: 16 };
const STAMP_HINGE = { y: -30, z: 45 };           // the swing's axis, from the rubber's middle
const STAMP_LIGHT = { x: -0.45, y: -0.55, z: 0.7 };
const STAMP_INK_SVG = (() => {
  const text = `font-family="Impact, 'Arial Black', 'Helvetica Neue', sans-serif" font-weight="900" text-anchor="middle"`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 560 200">
  <filter id="worn" x="0" y="0" width="100%" height="100%" color-interpolation-filters="sRGB">
    <feTurbulence type="fractalNoise" baseFrequency=".9" numOctaves="2" seed="7" result="grain"/>
    <feTurbulence type="fractalNoise" baseFrequency=".035" numOctaves="2" seed="3" result="blots"/>
    <feComposite in="grain" in2="blots" operator="arithmetic" k2=".5" k3=".5" result="wear"/>
    <feColorMatrix in="wear" type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  -10 0 0 0 6.8" result="keep"/>
    <feComposite in="SourceGraphic" in2="keep" operator="in"/>
  </filter>
  <g filter="url(#worn)" fill="rgb(206 18 34)" stroke="rgb(206 18 34)">
    <rect x="10" y="10" width="540" height="180" rx="22" fill="none" stroke-width="14"/>
    <rect x="30" y="30" width="500" height="140" rx="10" fill="none" stroke-width="4"/>
    <text x="280" y="140" ${text} font-size="112" stroke="none" textLength="440" lengthAdjust="spacingAndGlyphs">CHECKMATE</text>
    <path stroke="none" d="M60 100 l7 -16 l7 16 l-7 16 Z M486 100 l7 -16 l7 16 l-7 16 Z"/>
  </g>
</svg>`;
})();
const STAMP_LABEL_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 560 200">
  <rect x="10" y="10" width="540" height="180" rx="22" fill="none" stroke="rgb(190 30 40)" stroke-width="10"/>
  <text x="280" y="134" font-family="Impact, 'Arial Black', sans-serif" font-weight="900" font-size="96" text-anchor="middle"
    fill="rgb(190 30 40)" textLength="420" lengthAdjust="spacingAndGlyphs">CHECKMATE</text>
</svg>`;

/* How brightly a face with unit normal `n` is lit (0 to 1). */
function stampLit(n) {
  const L = STAMP_LIGHT, len = Math.hypot(L.x, L.y, L.z);
  return Math.max(0, (n.x * L.x + n.y * L.y + n.z * L.z) / len);
}

/* A face of the stamp, `w` by `h` cqw, centred on the stamp's axis and turned by `transform`
   (from lying face up at z 0), shaded by its normal `n`. */
function stampFace(stamp, className, w, h, transform, n) {
  const face = element(`stamp-face ${className}`, stamp);
  face.style.cssText = `left: ${-w / 2}cqw; top: ${-h / 2}cqw; width: ${w}cqw; height: ${h}cqw;
    transform: ${transform}; --l: ${(0.45 + 0.75 * stampLit(n)).toFixed(3)}`;
  return face;
}

/* A wall standing on z = `z0`, `w` wide and `d` high, `out` cqw from the axis, facing `angle`
   (0 facing down the screen, turning clockwise). */
function stampWall(stamp, className, w, d, z0, angle, out) {
  const a = (angle * Math.PI) / 180;
  return stampFace(stamp, className, w, d,
    `translateZ(${z0 + d / 2}cqw) rotateZ(${angle}deg) translateY(${out}cqw) rotateX(-90deg)`,
    { x: -Math.sin(a), y: Math.cos(a), z: 0 });
}

/* A box `w` by `h`, from z = `z0` up `d`: its four sides and top (and, if `bottom`, its bottom). */
function stampBox(stamp, className, { w, h, d }, z0, bottom = false) {
  stampWall(stamp, className, w, d, z0, 0, h / 2);
  stampWall(stamp, className, w, d, z0, 180, h / 2);
  stampWall(stamp, className, h, d, z0, -90, w / 2);
  stampWall(stamp, className, h, d, z0, 90, w / 2);
  const top = stampFace(stamp, `${className} top`, w, h, `translateZ(${z0 + d}cqw)`, { x: 0, y: 0, z: 1 });
  if (bottom) stampFace(stamp, `${className} bottom`, w, h, `translateZ(${z0}cqw) rotateX(180deg)`, { x: 0, y: 0, z: -1 });
  return top;
}

/* The whole stamp in `stamp`: rubber, block (with a label on top), a round handle and a knob (a
   stack of discs). */
function buildStamp(stamp) {
  stampBox(stamp, "rubber", STAMP_PAD, 0, true);
  const top = stampBox(stamp, "wood", STAMP_BLOCK, STAMP_PAD.d);
  const label = element("stamp-label", top);
  label.style.backgroundImage = `url("data:image/svg+xml,${encodeURIComponent(STAMP_LABEL_SVG)}")`;
  const base = STAMP_PAD.d + STAMP_BLOCK.d;
  const { r, length, faces } = STAMP_HANDLE;
  const side = 2 * r * Math.tan(Math.PI / faces) * 1.08;
  for (let i = 0; i < faces; i++) stampWall(stamp, "handle", side, length, base, (i * 360) / faces, r);
  const { r: kr, squash, discs } = STAMP_KNOB;
  const centre = base + length + kr * squash * 0.8;
  for (let i = 0; i < discs; i++) {
    const u = -0.92 + (1.84 * i) / (discs - 1);            // -1 bottom to 1 top of the knob
    const rr = kr * Math.sqrt(1 - u * u);
    const z = centre + u * kr * squash;
    stampFace(stamp, "knob", 2 * rr, 2 * rr, `translateZ(${z}cqw)`, { x: 0, y: 0, z: 0.35 + 0.65 * u });
  }
}

/* The stamp's transform: swung `swing` degrees up about STAMP_HINGE, lifted `lift` cqw, moved by
   (dx, dy), the whole turned `spin` degrees, and squashed to `sz` of its height. */
function stampPose({ swing = 0, lift = 0, dx = 0, dy = 0, spin = STAMP_ANGLE, sz = 1 } = {}) {
  const { y, z } = STAMP_HINGE;
  return `rotateZ(${spin}deg) translate3d(${dx}cqw, ${dy}cqw, ${lift}cqw) translate3d(0, ${y}cqw, ${z}cqw) `
    + `rotateX(${swing}deg) translate3d(0, ${-y}cqw, ${-z}cqw) scale3d(1, 1, ${sz})`;
}

/* Boing ball: the Amiga's red and white ball (1984) drops in from above, bounces across the board
   from the winning king to the mated king, spinning on its tilted axis with its shadow off to the
   side, and lands on him, flattening him; it bounces away off the top and he pops back up. Drawn on
   a canvas: the ball's 8 by 16 checks as quads, painted back to front. Positions in squares; the
   ball's height lifts it up the screen. Times in s. */
const BOING_G = 49;                 // squares per s^2
const BOING_R = 0.72;               // the ball's radius, in squares
const BOING_TILT = -0.3;            // its axis's tilt, in radians
const BOING_SPIN = 2 * Math.PI;     // radians per s
const BOING_HOPS = [2.6, 2.2, 2.8]; // the hops' heights, in squares, before the one onto the king
const BOING_KING_POP = 1;           // s from the ball's landing on the king to his popping back up

/* The ball's flight from `K` (the winning king) to `L` (the mated king), as segments { from, to, t0,
   dur, h(u) }: a drop from `drop` squares at `S`, hops (BOING_HOPS) to points along K to L, the last
   onto L, and a launch off towards `E`, all in squares. */
function boingFlight(K, L, S, E, drop) {
  const lerp = (u) => ({ x: K.x + (L.x - K.x) * u, y: K.y + (L.y - K.y) * u });
  const lands = [lerp(0.2), lerp(0.48), lerp(0.76), L];
  const segments = [];
  let t = 0;
  const add = (from, to, dur, h) => { segments.push({ from, to, t0: t, dur, h }); t += dur; };
  add(S, lands[0], Math.sqrt((2 * drop) / BOING_G), (u) => drop * (1 - u * u));
  BOING_HOPS.forEach((H, i) => add(lands[i], lands[i + 1], 2 * Math.sqrt((2 * H) / BOING_G), (u) => 4 * H * u * (1 - u)));
  const up = 0.55, v = Math.sqrt(2 * BOING_G * 9);
  add(L, E, up, (u) => v * u * up - 0.5 * BOING_G * (u * up) ** 2);
  return { segments, landings: segments.slice(1).map((s) => s.t0), end: t };
}

/* The ball, radius `R` px, centred at (cx, cy), turned `spin` radians about its axis. */
function drawBoing(ctx, cx, cy, R, spin) {
  const point = (phi, theta) => {
    const x = Math.cos(phi) * Math.sin(theta + spin), y = Math.sin(phi), z = Math.cos(phi) * Math.cos(theta + spin);
    const c = Math.cos(BOING_TILT), s = Math.sin(BOING_TILT);
    return { x: cx + (x * c - y * s) * R, y: cy + (x * s + y * c) * R, z };
  };
  const quads = [];
  for (let i = 0; i < 8; i++) {
    const a = -Math.PI / 2 + (i * Math.PI) / 8, b = a + Math.PI / 8;
    for (let j = 0; j < 16; j++) {
      const p = (j * Math.PI) / 8, q = p + Math.PI / 8;
      const z = point((a + b) / 2, (p + q) / 2).z;
      if (z > -0.35) quads.push({ z, red: (i + j) % 2 === 0, corners: [point(a, p), point(a, q), point(b, q), point(b, p)] });
    }
  }
  quads.sort((m, n) => m.z - n.z);
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, R, 0, 2 * Math.PI);
  ctx.clip();
  ctx.lineWidth = 1;
  ctx.lineJoin = "round";
  quads.forEach(({ red, corners }) => {
    ctx.beginPath();
    corners.forEach(({ x, y }, k) => (k ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
    ctx.closePath();
    ctx.fillStyle = ctx.strokeStyle = red ? "#d4161c" : "#f6f3ee";
    ctx.fill();
    ctx.stroke();
  });
  const shine = ctx.createRadialGradient(cx - 0.35 * R, cy - 0.4 * R, 0, cx - 0.35 * R, cy - 0.4 * R, 0.7 * R);
  shine.addColorStop(0, "rgb(255 255 255 / .55)");
  shine.addColorStop(1, "rgb(255 255 255 / 0)");
  ctx.fillStyle = shine;
  ctx.fillRect(cx - R, cy - R, 2 * R, 2 * R);
  const rim = ctx.createRadialGradient(cx, cy, 0.55 * R, cx, cy, R);
  rim.addColorStop(0, "rgb(0 0 0 / 0)");
  rim.addColorStop(1, "rgb(20 0 10 / .45)");
  ctx.fillStyle = rim;
  ctx.fillRect(cx - R, cy - R, 2 * R, 2 * R);
  ctx.restore();
}

/* Copper bars and a sine scroller, as in Amiga cracktros: rainbow bars swing up and down behind
   the pieces, front ones over back ones, while a message scrolls across the board, each letter
   riding a sine wave. Sizes in squares, times in s; `s` is a square's size in px. */
const COPPER_HUES = [0, 30, 55, 130, 200, 280];
const COPPER_BAR = 0.8;          // a bar's height
const COPPER_SWING = 2.6;        // how far the bars swing from the middle
const SCROLL_SPEED = 7.5;        // squares per s
const SCROLL_ADVANCE = 0.9;      // squares per letter
const SCROLL_SIZE = 1.25;        // the letters' height
const SCROLL_WAVE = { amplitude: 1.1, wavelength: 6, speed: 4 };

function drawCopper(ctx, s, now, alpha) {
  ctx.globalAlpha = alpha;
  COPPER_HUES
    .map((hue, i) => ({ hue, phase: 2.2 * now + i * 0.5 }))
    .sort((a, b) => Math.cos(a.phase) - Math.cos(b.phase))
    .forEach(({ hue, phase }) => {
      const y = (4 + COPPER_SWING * Math.sin(phase)) * s, h = COPPER_BAR * s;
      const bar = ctx.createLinearGradient(0, y - h / 2, 0, y + h / 2);
      bar.addColorStop(0, `hsl(${hue} 90% 12%)`);
      bar.addColorStop(0.5, `hsl(${hue} 100% 82%)`);
      bar.addColorStop(1, `hsl(${hue} 90% 12%)`);
      ctx.fillStyle = bar;
      ctx.fillRect(0, y - h / 2, 8 * s, h);
    });
}

function drawScroller(ctx, s, now, text) {
  const { amplitude, wavelength, speed } = SCROLL_WAVE;
  const size = SCROLL_SIZE * s;
  ctx.font = `900 ${size}px Impact, "Arial Black", sans-serif`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.lineJoin = "round";
  ctx.lineWidth = 0.12 * s;
  [...text].forEach((ch, i) => {
    const x = 8.5 + i * SCROLL_ADVANCE - SCROLL_SPEED * now;
    if (ch === " " || x < -1 || x > 9) return;
    const y = 4 + amplitude * Math.sin((2 * Math.PI * x) / wavelength + speed * now);
    const chrome = ctx.createLinearGradient(0, (y - 0.45 * SCROLL_SIZE) * s, 0, (y + 0.45 * SCROLL_SIZE) * s);
    chrome.addColorStop(0, "#fff7c0");
    chrome.addColorStop(0.45, "#f0a020");
    chrome.addColorStop(0.55, "#8a3a00");
    chrome.addColorStop(1, "#ffd860");
    ctx.strokeStyle = "#140818";
    ctx.strokeText(ch, x * s, y * s);
    ctx.fillStyle = chrome;
    ctx.fillText(ch, x * s, y * s);
  });
}

/* Rotozoomer: the squares (but not the pieces) spin about the winning king, zooming out and in,
   for `turns` whole turns, so they end back in place. `zoom` is the in-and-out swing and `out` the
   overall zoom out, both as powers of e at the peak; `pulses` swings in and out per run; `fade`
   (s) fades the squares in and out over the board's own. */
const ROTOZOOM = { duration: 4200, turns: 2, zoom: 1.1, out: 0.4, pulses: 2, fade: 0.25 };

/* Plasma: sums of sines, one of them rings round the mated king, looked up in a rainbow palette
   that cycles. Worked out on a small canvas (`res` pixels a side) and smoothed up to the board,
   under the pieces, with the dark squares shaded so the board still shows. Times in s. */
const PLASMA = { duration: 4800, res: 48, fade: 0.4, cycle: 90, alpha: 0.88, shade: 0.28 };
const PLASMA_PALETTE = Array.from({ length: 256 }, (_, i) => {
  const a = (2 * Math.PI * i) / 256;
  return [
    128 + 127 * Math.sin(a),
    128 + 127 * Math.sin(a + (2 * Math.PI) / 3),
    128 + 127 * Math.sin(a + (4 * Math.PI) / 3),
  ].map(Math.round);
});

function plasmaFrame(loser, now) {
  const { res, cycle } = PLASMA;
  const image = new ImageData(res, res), d = image.data;
  const lx = loser.x * res, ly = loser.y * res;
  for (let y = 0; y < res; y++) {
    for (let x = 0; x < res; x++) {
      const v = Math.sin(x / 7 + now * 1.3)
        + Math.sin((y / 5 - now * 1.7) / 1.6)
        + Math.sin((x + y) / 11 + now * 0.9)
        + Math.sin(Math.hypot(x - lx, y - ly) / 3.2 - now * 5);
      const [r, g, b] = PLASMA_PALETTE[(Math.floor(v * 40 + now * cycle) % 256 + 256) % 256];
      const k = 4 * (y * res + x);
      d[k] = r; d[k + 1] = g; d[k + 2] = b; d[k + 3] = 255;
    }
  }
  return image;
}

/* Hyper Demon (Sorath, 2022): the board drops into a black void that spills past its edges, its
   squares only a faint red lattice with a translucent wave rippling out of the mated king; the
   other pieces turn to glass; prismatic streaks rush out of the king, faster the farther out, like
   the game's fisheye; a swarm of red dagger shards spirals into him while his red and cyan ghosts
   glitch apart. CSS 3D models float over it all: a vast translucent icosahedron cage round the
   board, a red one hovering over the mated king, and cyan octahedron gems orbiting through the
   cage. On impact the red one implodes, two inverted frames, burst rings, a shake, and the gems
   fly out at the camera. Positions in board widths, times in s (ms in HYPER). */
const HYPER = {
  duration: 4400, hit: 2600, veil: 0.3, out: 0.7, streaks: 140, shards: 48, margin: 0.35, gems: 7,
  glass: 0.55,
};

function hyperScene(seed) {
  const random = seededRandom(seed);
  return {
    streaks: Array.from({ length: HYPER.streaks }, () => ({
      angle: 2 * Math.PI * random(), speed: 0.45 + 0.6 * random(), phase: random(), hue: 360 * random(),
    })),
    shards: Array.from({ length: HYPER.shards }, () => ({
      angle: 2 * Math.PI * random(), r: 0.45 + 0.5 * random(), spin: 1.6 + 1.4 * random(), size: 0.012 + 0.012 * random(),
    })),
  };
}

function drawHyper(ctx, size, now, scene, loser) {
  const hit = HYPER.hit / 1000, end = HYPER.duration / 1000;
  const env = Math.max(0, Math.min(1, now / HYPER.veil, (end - now) / HYPER.out));
  const cx = loser.x * size, cy = loser.y * size;
  const m = HYPER.margin * size;
  ctx.globalCompositeOperation = "source-over";
  const dark = ctx.createRadialGradient(size / 2, size / 2, 0.72 * size, size / 2, size / 2, (0.5 + HYPER.margin) * size);
  dark.addColorStop(0, `rgb(0 0 0 / ${0.96 * env})`);
  dark.addColorStop(1, "rgb(0 0 0 / 0)");
  ctx.fillStyle = dark;
  ctx.fillRect(-m, -m, size + 2 * m, size + 2 * m);
  const s = size / 8;
  for (let r = 0; r < 8; r++) {
    for (let f = 0; f < 8; f++) {
      const d = Math.hypot(f + 0.5 - loser.x * 8, r + 0.5 - loser.y * 8);
      const wave = Math.max(0, Math.sin(d * 1.3 - now * 7)) ** 4;
      ctx.fillStyle = `rgb(255 20 50 / ${(0.03 + 0.2 * wave) * env})`;
      ctx.fillRect(f * s, r * s, s, s);
      if ((r + f) % 2 === 0) {
        ctx.fillStyle = `rgb(255 255 255 / ${0.06 * env})`;
        ctx.fillRect(f * s, r * s, s, s);
      }
    }
  }
  ctx.strokeStyle = `rgb(255 40 70 / ${0.32 * env})`;
  ctx.lineWidth = Math.max(1, size / 400);
  ctx.beginPath();
  for (let i = 0; i <= 8; i++) {
    ctx.moveTo(i * s, 0); ctx.lineTo(i * s, size);
    ctx.moveTo(0, i * s); ctx.lineTo(size, i * s);
  }
  ctx.stroke();
  ctx.globalCompositeOperation = "lighter";
  ctx.lineCap = "round";
  const rush = 0.75 * env * Math.min(1, 0.35 + now / hit);
  scene.streaks.forEach(({ angle, speed, phase, hue }) => {
    const d = (now * speed * (1 + now / hit) + phase) % 1;
    const r = 0.03 + 1.3 * d ** 2.2, len = 0.02 + 0.35 * d ** 2.5;
    const dx = Math.cos(angle), dy = Math.sin(angle);
    ctx.strokeStyle = `hsl(${(hue + now * 240) % 360} 100% 65% / ${rush * d})`;
    ctx.lineWidth = (0.003 + 0.012 * d) * size;
    ctx.beginPath();
    ctx.moveTo(cx + dx * r * size, cy + dy * r * size);
    ctx.lineTo(cx + dx * (r + len) * size, cy + dy * (r + len) * size);
    ctx.stroke();
  });
  if (now < hit) {
    const k = now / hit;
    ctx.globalCompositeOperation = "source-over";
    scene.shards.forEach(({ angle, r, spin, size: w }) => {
      const a = angle + spin * now * (1 + 3 * k), rr = r * (1 - k) ** 1.6;
      const x = cx + Math.cos(a) * rr * size, y = cy + Math.sin(a) * rr * size;
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(a + Math.PI / 2 + 0.6);
      ctx.scale(w * size, w * size);
      const dagger = (k) => {
        ctx.beginPath();
        ctx.moveTo(0, -3.2 * k); ctx.lineTo(k, 0); ctx.lineTo(0, 1.2 * k); ctx.lineTo(-k, 0);
        ctx.fill();
      };
      ctx.fillStyle = `rgb(220 0 24 / ${env})`;
      dagger(1);
      ctx.fillStyle = `rgb(255 150 120 / ${env})`;
      dagger(0.3);
      ctx.restore();
    });
  } else {
    const t = now - hit;
    [["255 255 255", 0], ["255 40 60", 0.08], ["40 230 255", 0.16]].forEach(([rgb, lag]) => {
      const u = t - lag;
      if (u <= 0 || u > 0.7) return;
      ctx.strokeStyle = `rgb(${rgb} / ${1 - u / 0.7})`;
      ctx.lineWidth = (0.05 * (1 - u / 0.7) + 0.004) * size;
      ctx.beginPath();
      ctx.arc(cx, cy, u * 1.7 * size, 0, 2 * Math.PI);
      ctx.stroke();
    });
  }
  // Everything fades out towards the canvas's rim, so nothing ends at its edge.
  const rim = ctx.createRadialGradient(size / 2, size / 2, 0.72 * size, size / 2, size / 2, (0.5 + HYPER.margin) * size);
  rim.addColorStop(0, "#000");
  rim.addColorStop(1, "rgb(0 0 0 / 0)");
  ctx.globalCompositeOperation = "destination-in";
  ctx.fillStyle = rim;
  ctx.fillRect(-m, -m, size + 2 * m, size + 2 * m);
  ctx.globalCompositeOperation = "source-over";
}

/* Polyhedra for the CSS 3D models: unit vertices and the triangles joining any three vertices an
   `edge` apart from each other. */
const PHI = (1 + Math.sqrt(5)) / 2;
function polyhedron(points, edge) {
  const close = (p, q) => Math.abs(Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]) - edge) < 1e-6;
  const faces = [];
  points.forEach((a, i) => points.forEach((b, j) => points.forEach((c, k) => {
    if (i < j && j < k && close(a, b) && close(b, c) && close(a, c)) faces.push([i, j, k]);
  })));
  const vertices = points.map((p) => p.map((v) => v / Math.hypot(...p)));
  return { vertices, faces };
}
const ICOSAHEDRON = polyhedron([1, -1].flatMap((a) => [1, -1].flatMap((b) => [
  [0, a, b * PHI], [a, b * PHI, 0], [b * PHI, 0, a],
])), 2);
const OCTAHEDRON = polyhedron([[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]], Math.SQRT2);

/* A CSS 3D model of `shape`, `radius` px, in `parent`: an anchor (.hyper-model, to place and move)
   holding a spinner (.hyper-spin, to turn) holding its faces, each a 100px right triangle mapped
   onto three vertices by a matrix3d. `kind` picks the faces' look in the CSS. */
function hyperModel(parent, shape, radius, kind) {
  const model = element("hyper-model", parent);
  const spin = element("hyper-spin", model);
  const at = (i) => shape.vertices[i].map((v) => v * radius);
  shape.faces.forEach(([i, j, k]) => {
    const [a, b, c] = [at(i), at(j), at(k)];
    const x = b.map((v, n) => (v - a[n]) / 100), y = c.map((v, n) => (v - a[n]) / 100);
    const cross = [x[1] * y[2] - x[2] * y[1], x[2] * y[0] - x[0] * y[2], x[0] * y[1] - x[1] * y[0]];
    const n = cross.map((v) => v / Math.hypot(...cross));
    const face = element(`hyper-face ${kind}`, spin);
    face.style.transform = `matrix3d(${[...x, 0, ...y, 0, ...n, 0, ...a, 1].map((v) => +v.toFixed(5)).join(",")})`;
  });
  return { model, spin };
}

/* The Hyper Demon's floating models (see HYPER), in `over`; `loser` is the mated king's centre in
   board widths. They're built in an 800px world (100px squares), scaled to fit the board as it
   resizes. Returns their animations. */
function hyperModels(over, loser, ms, hit) {
  const S = 100;
  const fade = element("hyper-fade", over);
  const fit = () => { fade.style.scale = `${over.clientWidth / (8 * S)}`; };
  fit();
  const resize = new ResizeObserver(fit);
  resize.observe(over);
  setTimeout(() => resize.disconnect(), ms + 500);
  const camera = element("hyper-camera", fade);
  camera.style.perspective = `${12 * S}px`;
  const place = (model, x, y) => { model.style.left = `${x}px`; model.style.top = `${y}px`; };
  const turn = (spin, x, y, duration) => spin.animate([
    { transform: "rotateX(0) rotateY(0)" }, { transform: `rotateX(${x}deg) rotateY(${y}deg)` },
  ], { duration, easing: "linear", fill: "forwards" });

  const cage = hyperModel(camera, ICOSAHEDRON, 5.4 * S, "cage");
  place(cage.model, 4 * S, 4 * S);
  const crown = hyperModel(camera, ICOSAHEDRON, 0.8 * S, "red");
  place(crown.model, loser.x * 8 * S, loser.y * 8 * S);
  const random = seededRandom(7);
  const gems = Array.from({ length: HYPER.gems }, (_, i) => {
    const gem = hyperModel(camera, OCTAHEDRON, (0.32 + 0.2 * random()) * S, "cyan");
    place(gem.model, 4 * S, 4 * S);
    const a0 = (2 * Math.PI * i) / HYPER.gems, R = (3.8 + 1.2 * random()) * S;
    const path = Array.from({ length: 33 }, (_, k) => {
      const t = (k / 32) * ms, a = a0 + 1.1 * (t / 1000);
      const u = Math.max(0, (t - hit) / (ms - hit)) ** 2;
      const r = R * (1 + 1.6 * u);
      const z = Math.sin(a) * 2.4 * S + 8 * S * u;
      return { translate: `${(Math.cos(a) * r).toFixed(1)}px ${(Math.sin(a) * 0.5 * r).toFixed(1)}px ${z.toFixed(1)}px` };
    });
    return [
      gem.model.animate(path, { duration: ms, easing: "linear" }),
      turn(gem.spin, 360 + 360 * random(), 540 + 540 * random(), ms),
    ];
  });
  return [
    fade.animate([
      { opacity: 0 }, { opacity: 1, offset: 300 / ms }, { opacity: 1, offset: 1 - HYPER.out * 1000 / ms }, { opacity: 0 },
    ], { duration: ms, fill: "forwards" }),
    turn(cage.spin, 70, 160, ms),
    cage.model.animate([{ scale: "0.6" }, { scale: "1", offset: 0.25, easing: "ease-out" }, { scale: "1.08", offset: hit / ms },
      { scale: "1.5", offset: (hit + 500) / ms, easing: "ease-out" }, { scale: "1.6" }], { duration: ms, fill: "forwards" }),
    turn(crown.spin, 720, 1080, hit),
    crown.model.animate([
      { scale: "0", translate: `0 0 ${0.6 * S}px` }, { scale: "1", offset: 400 / ms, easing: "ease-out" },
      { scale: "1.2", translate: `0 ${-0.15 * S}px ${0.6 * S}px`, offset: (hit - 150) / ms, easing: "ease-in" },
      { scale: "0", translate: `0 0 ${0.6 * S}px`, offset: hit / ms }, { scale: "0", translate: `0 0 ${0.6 * S}px` },
    ], { duration: ms, fill: "forwards" }),
    ...gems.flat(),
  ];
}

export const ANIMATIONS = {
  hyper: {
    name: "Hyper Demon",
    play({ under, over }, { loser, pieces, winnerKing, loserKing, orientation, boardEl }) {
      const H = HYPER, ms = H.duration, hit = H.hit;
      under.classList.add("unclipped");
      over.classList.add("unclipped");
      const scene = hyperScene(666);
      const voidLayer = new CanvasAnimation(under, ms, (ctx, size, now) => drawHyper(ctx, size, now, scene, loser), H.margin);
      voidLayer.canvas.classList.add("on-top");
      const loserEl = pieces.find((el) => el.cgKey === loserKing);
      const winnerEl = pieces.find((el) => el.cgKey === winnerKing);
      const l = squareCorner(loserKing, orientation);
      const art = getComputedStyle(loserEl).backgroundImage;
      const random = seededRandom(13);
      const ghost = (className, sign) => {
        const g = element(`hyper-ghost ${className}`, under);
        g.style.left = `${l.x * 12.5}%`;
        g.style.top = `${l.y * 12.5}%`;
        g.style.maskImage = g.style.webkitMaskImage = art;
        const jitter = Array.from({ length: 14 }, (_, i) => ({
          translate: `${sign * (4 + 10 * random())}% ${(random() - 0.5) * 12}%`, opacity: 0.9,
          offset: (0.25 + (0.75 * i) / 14) * (hit / ms), easing: "steps(1, end)",
        }));
        return g.animate([
          { translate: "0 0", opacity: 0 }, { translate: "0 0", opacity: 0, offset: 0.2 * (hit / ms) },
          ...jitter,
          { translate: "0 0", opacity: 1, offset: hit / ms, easing: "ease-out" },
          { translate: `${sign * 90}% 0`, opacity: 0, offset: (hit + 450) / ms }, { translate: `${sign * 90}% 0`, opacity: 0 },
        ], { duration: ms, fill: "forwards" });
      };
      const flash = element("hyper-flash", over);
      const models = hyperModels(over, loser, ms, hit);
      const glass = pieces.filter((el) => el !== loserEl && el !== winnerEl).map((el) => el.animate([
        { opacity: 1 }, { opacity: H.glass, offset: 400 / ms }, { opacity: H.glass, offset: 1 - H.out * 1000 / ms }, { opacity: 1 },
      ], { duration: ms }));
      over.append(flash);
      return [
        voidLayer,
        ...models,
        ...glass,
        ghost("red", -1),
        ghost("cyan", 1),
        flash.animate([
          { opacity: 0 }, { opacity: 1, offset: 0.4 }, { opacity: 0, offset: 0.5 },
          { opacity: 1, offset: 0.8 }, { opacity: 0, offset: 0.9 }, { opacity: 0 },
        ].map((k) => ({ ...k, easing: "steps(1, end)" })), { duration: 200, delay: hit }),
        boardEl.animate([
          { translate: "0 0" }, { translate: "0 1.4%", offset: 0.15 },
          { translate: "-.7% -.6%", offset: 0.4 }, { translate: ".3% .3%", offset: 0.7 }, { translate: "0 0" },
        ], { duration: 400, delay: hit, easing: "ease-out" }),
        winnerEl.animate([
          { translate: "0 0", easing: "ease-out" }, { translate: "0 -30%", offset: 0.25, easing: "ease-in" },
          { translate: "0 0", offset: 0.5, easing: "ease-out" }, { translate: "0 -30%", offset: 0.75, easing: "ease-in" },
          { translate: "0 0" },
        ], { duration: 900, delay: hit + 500 }),
      ];
    },
  },
  plasma: {
    name: "Plasma",
    play({ under }, { loser, pieces, winnerKing }) {
      const P = PLASMA, ms = P.duration;
      const small = document.createElement("canvas");
      small.width = small.height = P.res;
      const smallCtx = small.getContext("2d");
      const draw = (ctx, size, now) => {
        smallCtx.putImageData(plasmaFrame(loser, now), 0, 0);
        const fade = Math.max(0, Math.min(1, now / P.fade, (ms / 1000 - now) / P.fade));
        ctx.globalAlpha = P.alpha * fade;
        ctx.imageSmoothingEnabled = true;
        ctx.drawImage(small, 0, 0, size, size);
        ctx.globalAlpha = P.shade * fade;
        ctx.fillStyle = "#000";
        const s = size / 8;
        for (let r = 0; r < 8; r++) for (let f = (r + 1) % 2; f < 8; f += 2) ctx.fillRect(f * s, r * s, s, s);
      };
      const glow = new CanvasAnimation(under, ms, draw);
      glow.canvas.classList.add("on-top");
      const winnerEl = pieces.find((el) => el.cgKey === winnerKing);
      return [
        glow,
        winnerEl.animate([
          { translate: "0 0", easing: "ease-out" }, { translate: "0 -30%", offset: 0.25, easing: "ease-in" },
          { translate: "0 0", offset: 0.5, easing: "ease-out" }, { translate: "0 -30%", offset: 0.75, easing: "ease-in" },
          { translate: "0 0" },
        ], { duration: 900, delay: 600 }),
      ];
    },
  },
  rotozoom: {
    name: "Rotozoomer",
    play({ under }, { centre, pieces, winnerKing, boardEl }) {
      const style = getComputedStyle(boardEl);
      const light = style.getPropertyValue("--cg-light").trim() || "#f0d9b5";
      const dark = style.getPropertyValue("--cg-dark").trim() || "#b58863";
      const R = ROTOZOOM;
      const ms = R.duration;
      const tiles = new Map();
      // A 2 by 2 squares tile, light at the top left like a8 (or h1), drawn once per size.
      const tile = (ctx, s) => {
        if (!tiles.has(s)) {
          const c = document.createElement("canvas");
          c.width = c.height = 2 * s;
          const t = c.getContext("2d");
          t.fillStyle = light;
          t.fillRect(0, 0, 2 * s, 2 * s);
          t.fillStyle = dark;
          t.fillRect(s, 0, s, s);
          t.fillRect(0, s, s, s);
          tiles.set(s, ctx.createPattern(c, "repeat"));
        }
        return tiles.get(s);
      };
      const draw = (ctx, size, now) => {
        const s = size / 8, px = Math.ceil(s);
        const u = now / (ms / 1000);
        const ease = u * u * (3 - 2 * u);
        const swell = Math.sin(Math.PI * u) ** 2;
        const angle = 2 * Math.PI * R.turns * ease;
        const zoom = Math.exp(swell * R.zoom * Math.sin(2 * Math.PI * R.pulses * u - Math.PI / 2) - swell * R.out);
        const kx = centre.x * size, ky = centre.y * size;
        ctx.globalAlpha = Math.min(1, now / R.fade, (ms / 1000 - now) / R.fade);
        ctx.translate(kx, ky);
        ctx.rotate(angle);
        ctx.scale(zoom, zoom);
        ctx.translate(-kx, -ky);
        ctx.scale(s / px, s / px);
        ctx.fillStyle = tile(ctx, px);
        const reach = (12 * px) / zoom, cx = (kx * px) / s, cy = (ky * px) / s;
        ctx.fillRect(cx - reach, cy - reach, 2 * reach, 2 * reach);
      };
      const floor = new CanvasAnimation(under, ms, draw);
      floor.canvas.classList.add("on-top");
      const winnerEl = pieces.find((el) => el.cgKey === winnerKing);
      return [
        floor,
        winnerEl.animate([
          { translate: "0 0", easing: "ease-out" }, { translate: "0 -30%", offset: 0.25, easing: "ease-in" },
          { translate: "0 0", offset: 0.5, easing: "ease-out" }, { translate: "0 -30%", offset: 0.75, easing: "ease-in" },
          { translate: "0 0" },
        ], { duration: 900, delay: ms - 500 }),
      ];
    },
  },
  replay: {
    name: "Replay",
    play({ over }, { cg, orientation, restoreBoard, boardEl, replay = REPLAY_GAME }) {
      const start = replay.startFen ? { fen: replay.startFen, gameVariant: replay.variant } : undefined;
      const game = new Chess(start);
      const startFen = game.fen();
      const moves = replay.moves.trim().split(/\s+/).map((san) => {
        const move = game.move(san);
        if (!move) throw new Error(`replay: illegal move ${san}`);
        return move;
      });
      const times = replayTimes(moves.length);
      const mateAt = times[times.length - 1];
      const mateLands = mateAt + REPLAY.mateGlide;
      const ms = mateLands + REPLAY.hold;
      const last = moves[moves.length - 1];
      const mated = squareCentre(kingSquareIn(last.fen, last.color === "w" ? "b" : "w"), orientation);
      const winnerName = last.color === "w" ? replay.white : replay.black;
      const rated = (name, elo) => (elo ? `${name} (${elo})` : name);
      const title = `${rated(replay.white, replay.whiteElo)} – ${rated(replay.black, replay.blackElo)}, ${replay.date}`;
      let shown = -1;

      const showPly = (ply) => {
        if (ply === shown) return;
        const step = ply === shown + 1;
        const move = moves[ply - 1];
        const gap = ply === moves.length ? REPLAY.mateGlide
          : ply === 0 ? 0 : Math.min(160, 0.9 * (times[ply] - times[ply - 1]));
        cg.set({
          animation: { enabled: step && gap > 15, duration: gap },
          fen: move ? move.fen : startFen,
          lastMove: move ? [move.from, move.to] : undefined,
          turnColor: ply % 2 === 0 ? "white" : "black",
          check: Boolean(move && move.inCheck),
        });
        shown = ply;
      };

      const draw = (ctx, size, now) => {
        const t = now * 1000;
        if (t >= ms) { restoreBoard(); return; }
        showPly(times.filter((at) => at <= t).length);
        const square = size / 8;
        ctx.save();
        ctx.beginPath();
        ctx.rect(0, 0, size, size);
        ctx.clip();

        ctx.globalCompositeOperation = "lighter";
        moves.forEach((move, i) => {
          const age = t - times[i];
          if (!move.captured || age < 0 || age > 380 || i === moves.length - 1) return;
          const c = squareCentre(move.to, orientation);
          const k = age / 380;
          const g = ctx.createRadialGradient(c.x * size, c.y * size, 0, c.x * size, c.y * size, (0.35 + 0.6 * k) * square);
          g.addColorStop(0, `rgb(255 255 240 / ${0.95 * (1 - k)})`);
          g.addColorStop(0.5, `rgb(255 170 40 / ${0.6 * (1 - k)})`);
          g.addColorStop(1, "rgb(255 80 0 / 0)");
          ctx.fillStyle = g;
          ctx.fillRect(c.x * size - square, c.y * size - square, 2 * square, 2 * square);
        });
        const sinceMate = t - mateLands;
        if (sinceMate >= 0) {
          const k = Math.min(1, sinceMate / 900);
          const x = mated.x * size, y = mated.y * size;
          const g = ctx.createRadialGradient(x, y, 0, x, y, (0.5 + 3 * k) * square);
          g.addColorStop(0, `rgb(255 250 220 / ${0.9 * (1 - k)})`);
          g.addColorStop(0.6, `rgb(255 120 30 / ${0.5 * (1 - k)})`);
          g.addColorStop(1, "rgb(200 0 0 / 0)");
          ctx.fillStyle = g;
          ctx.fillRect(0, 0, size, size);
          ctx.strokeStyle = `rgb(255 220 150 / ${1 - k})`;
          ctx.lineWidth = 0.012 * size;
          ctx.beginPath();
          ctx.arc(x, y, (0.3 + 3.2 * k) * square, 0, 2 * Math.PI);
          ctx.stroke();
        }

        ctx.globalCompositeOperation = "source-over";
        const done = Math.min(1, shown / moves.length);
        const bar = 0.014 * size;
        ctx.fillStyle = "rgb(0 0 0 / .45)";
        ctx.fillRect(0, size - bar, size, bar);
        ctx.fillStyle = "hsl(45 100% 58%)";
        ctx.fillRect(0, size - bar, done * size, bar);
        ctx.fillStyle = "rgb(255 90 40 / .9)";
        moves.forEach((move, i) => {
          if (move.captured && i < shown) ctx.fillRect(((i + 0.5) / moves.length) * size - 1, size - bar, 2, bar);
        });
        ctx.restore();

        const labelY = size * (1 + REPLAY_LABEL_GAP);
        const fadeIn = Math.min(1, t / 250);
        if (t < REPLAY.intro + 600) pill(ctx, size, title, size / 2, labelY, fadeIn);
        else if (sinceMate < 0) pill(ctx, size, moveLabel(moves[Math.max(0, shown - 1)], Math.max(0, shown - 1)), size / 2, labelY, 1);
        else pill(ctx, size, `${last.san}  Checkmate · ${winnerName} wins ${replay.result}`,
          size / 2, labelY, Math.min(1, sinceMate / 300));
      };

      over.classList.add("unclipped");
      const canvas = new CanvasAnimation(over, ms, draw, 2 * REPLAY_LABEL_GAP);
      canvas.canvas.classList.add("on-top");
      return [
        {
          cancel() { canvas.cancel(); restoreBoard(); },
          pause() { canvas.pause(); },
          get endTime() { return ms; },
          get currentTime() { return canvas.currentTime; },
          set currentTime(value) { canvas.currentTime = value; },
        },
        boardEl.animate([
          { translate: "0 0" }, { translate: "-1.5% 1%" }, { translate: "1.2% -1.2%" },
          { translate: "-0.8% -0.5%" }, { translate: "0.5% 0.8%" }, { translate: "0 0" },
        ], { duration: 380, delay: mateLands, easing: "linear" }),
      ];
    },
  },
  tipped: {
    name: "Tipped king",
    play({ over }, { pieces, winnerKing, loserKing, orientation, boardEl }) {
      const ms = TIP_MS;
      over.classList.add("unclipped");
      const loserEl = pieces.find((el) => el.cgKey === loserKing);
      const winnerEl = pieces.find((el) => el.cgKey === winnerKing);
      const loser = loserEl.classList.contains("white") ? "white" : "black";
      const flinchers = pieces.filter((el) => el !== loserEl && el.classList.contains(loser));
      const corner = squareCorner(loserKing, orientation);
      const dir = corner.x >= 3.5 ? 1 : -1;
      const toEdge = dir > 0 ? 8 - corner.x : corner.x + 1;

      const king = document.createElement("piece");
      king.className = `king ${loser} tipped-king`;
      king.style.left = `${(corner.x / 8) * 100}%`;
      king.style.top = `${(corner.y / 8) * 100}%`;
      king.style.transformOrigin = dir > 0 ? "80% 90%" : "20% 90%";
      over.append(king);

      const pivot = { x: corner.x + (dir > 0 ? 0.8 : 0.2), y: corner.y + 0.9 };
      const sparks = makeDust(1066, pivot, dir, squareCorner(winnerKing, orientation));
      const canvas = new CanvasAnimation(over, ms, (ctx, size, now) => drawDust(ctx, size, now, sparks));
      canvas.canvas.classList.add("on-top");

      const roll = TIP.gone - TIP.rolls;
      const edgeAt = (TIP.edge - TIP.rolls) / roll;
      // The roll turns about the king's centre rather than the corner it fell about; lying at
      // 90° about that corner is the same as lying at 90° about the centre, moved by `lying`.
      const lying = { x: 0.7 * dir, y: 0.1 };
      const rollAt = (x, y) => translateBy(lying.x + x, lying.y + y);
      return [
        loserEl.animate([{ opacity: 0 }, { opacity: 0, offset: 0.95 }, { opacity: 1 }], { duration: ms }),
        king.animate(tipFrames(dir), { duration: TIP.lands + 450, fill: "forwards" }),
        king.animate([
          { transformOrigin: "50% 50%", rotate: `${90 * dir}deg`, translate: rollAt(0, 0), opacity: 1, easing: "ease-in" },
          { transformOrigin: "50% 50%", rotate: `${(90 + 360) * dir}deg`, translate: rollAt(dir * toEdge, 0), offset: edgeAt, easing: "ease-in" },
          { transformOrigin: "50% 50%", rotate: `${(90 + 540) * dir}deg`, translate: rollAt(dir * (toEdge + 0.8), 4), opacity: 0 },
        ], { duration: roll, delay: TIP.rolls, fill: "forwards" }),
        ...flinchers.map((el, i) => el.animate([
          { translate: "0 0" }, { translate: "0 -14%", offset: 0.35 }, { translate: "0 0" },
        ], { duration: 280, delay: TIP.lands + 40 + i * 25, easing: "ease-out" })),
        boardEl.animate([
          { translate: "0 0" }, { translate: "0 1%" }, { translate: "0 -.6%" }, { translate: "0 .3%" }, { translate: "0 0" },
        ], { duration: 260, delay: TIP.lands, easing: "linear" }),
        winnerEl.animate([
          { translate: "0 0", easing: "ease-out" }, { translate: "0 -35%", offset: 0.22, easing: "ease-in" },
          { translate: "0 0", offset: 0.45, easing: "ease-out" }, { translate: "0 -35%", offset: 0.67, easing: "ease-in" },
          { translate: "0 0" },
        ], { duration: 1100, delay: TIP.cheer }),
        winnerEl.animate([
          { filter: "drop-shadow(0 0 0 hsl(48 100% 60% / 0))" },
          { filter: "drop-shadow(0 0 .6vmin hsl(48 100% 60% / .95))", offset: 0.2 },
          { filter: "drop-shadow(0 0 .6vmin hsl(48 100% 60% / .95))", offset: 0.8 },
          { filter: "drop-shadow(0 0 0 hsl(48 100% 60% / 0))" },
        ], { duration: ms - TIP.cheer, delay: TIP.cheer }),
        canvas,
      ];
    },
  },
  conga: {
    name: "Conga line",
    play({ under, over }, { pieces, winnerKing, orientation }) {
      const ms = CONGA_MS;
      const kingEl = pieces.find((el) => el.cgKey === winnerKing);
      const winner = kingEl.classList.contains("white") ? "white" : "black";
      const theirs = pieces.filter((el) => !el.classList.contains(winner));
      const home = (el) => squareCorner(el.cgKey, orientation);
      const kingHome = home(kingEl);
      // The king first, then the others by how near they stand to it, so the line forms up in order.
      const dancers = [kingEl, ...pieces
        .filter((el) => el.classList.contains(winner) && el !== kingEl)
        .sort((a, b) => Math.hypot(home(a).x - kingHome.x, home(a).y - kingHome.y)
          - Math.hypot(home(b).x - kingHome.x, home(b).y - kingHome.y))];
      const path = congaPath();
      const start = path.nearest({ x: kingHome.x + 0.5, y: kingHome.y + 0.5 });
      const stagger = Math.min(150, 1200 / dancers.length);
      const marchAt = 400 + (dancers.length - 1) * stagger + CONGA_JOIN + 150;
      const marchMs = CONGA_HOME_AT - marchAt;

      const veil = element("coronation-veil", under);
      const tracks = [];
      const animations = dancers.flatMap((source, i) => {
        const from = home(source);
        const el = document.createElement("piece");
        el.className = `${roleOf(source)} ${winner} conga-dancer${i === 0 ? " conga-leader" : ""}`;
        el.style.left = `${(from.x / 8) * 100}%`;
        el.style.top = `${(from.y / 8) * 100}%`;
        el.style.zIndex = String(20 - i);
        over.append(el);

        const along = (since) => path.at(start - CONGA_GAP * i + (CONGA_SPEED * since) / 1000);
        const steps = Math.ceil(marchMs / CONGA_SAMPLE);
        const track = Array.from({ length: steps + 1 }, (_, k) => {
          const since = Math.min(marchMs, k * CONGA_SAMPLE);
          return { at: marchAt + since, ...along(since), lift: congaLift(since) };
        });
        tracks.push(track);
        const first = track[0], last = track[track.length - 1];
        const offset = (p) => ({ x: p.x - 0.5 - from.x, y: p.y - 0.5 - from.y });
        const join = offset(first), leave = offset(last);
        const joinAt = 400 + i * stagger;
        const lift = (d) => 0.6 + 0.12 * Math.hypot(d.x, d.y);
        return [
          el.animate(hopFrames(join.x, join.y, lift(join)),
            { duration: CONGA_JOIN, delay: joinAt, easing: "linear", fill: "forwards" }),
          el.animate(track.map((p) => {
            const d = offset(p);
            return { translate: translateBy(d.x, d.y - p.lift) };
          }), { duration: marchMs, delay: marchAt, easing: "linear", fill: "forwards" }),
          el.animate(congaSway(), {
            duration: 8 * CONGA_BEAT, delay: marchAt, iterations: marchMs / (8 * CONGA_BEAT), easing: "ease-in-out",
          }),
          el.animate(arriveFrames(leave.x, leave.y, lift(leave)),
            { duration: CONGA_JOIN, delay: CONGA_HOME_AT + 100 + i * 90, easing: "linear", fill: "forwards" }),
        ];
      });

      const visits = discoVisits(tracks);
      const disco = new CanvasAnimation(under, ms, (ctx, size, now) => drawDisco(ctx, size, now, visits));
      disco.canvas.classList.add("on-top");
      const hold = { duration: ms };
      return [
        ...dancers.map((el) => el.animate([{ opacity: 0 }, { opacity: 0, offset: 0.97 }, { opacity: 1 }], hold)),
        ...theirs.map((el) => el.animate([
          { filter: "none", opacity: 1 },
          { filter: "grayscale(1) brightness(.6)", opacity: 0.5, offset: 0.05 },
          { filter: "grayscale(1) brightness(.6)", opacity: 0.5, offset: 0.93 },
          { filter: "none", opacity: 1 },
        ], hold)),
        veil.animate([{ opacity: 0 }, { opacity: 0.8, offset: 0.05 }, { opacity: 0.8, offset: 0.9 }, { opacity: 0 }],
          { duration: ms, fill: "forwards" }),
        over.animate([{ opacity: 1 }, { opacity: 1, offset: 0.97 }, { opacity: 0 }], { duration: ms, fill: "forwards" }),
        disco, ...animations,
      ];
    },
  },
  coronation: {
    name: "Coronation",
    play({ under, over }, { pieces, winnerKing, orientation }) {
      const ms = CORONATION_MS;
      const at = (t) => t / ms;
      const kingEl = pieces.find((el) => el.cgKey === winnerKing);
      const winner = kingEl.classList.contains("white") ? "white" : "black";
      const ours = pieces.filter((el) => el.classList.contains(winner));
      const theirs = pieces.filter((el) => !el.classList.contains(winner));
      const hold = { duration: ms };

      const veil = element("coronation-veil", under);
      const burst = element("sunburst", under);
      burst.style.left = `${(THRONE.x / 8) * 100}%`;
      burst.style.top = `${(THRONE.y / 8) * 100}%`;
      const rays = element("rays", burst);
      element("glow", burst);

      const placeAt = (el, corner) => {
        el.style.left = `${(corner.x / 8) * 100}%`;
        el.style.top = `${(corner.y / 8) * 100}%`;
      };
      const clone = (source, parent, extra) => {
        const el = document.createElement("piece");
        el.className = `${roleOf(source)} ${winner} ${extra}`;
        parent.append(el);
        return el;
      };

      const court = seatCourt(ours.filter((el) => el !== kingEl), orientation);
      const stagger = Math.min(180, 1200 / Math.max(1, court.length));
      const courtAnimations = court.flatMap((c, i) => {
        const el = clone(c.el, over, "coronation-court");
        placeAt(el, c.from);
        const toward = Math.sign(THRONE.x - c.place.x);
        return [
          el.animate(hopFrames(c.place.x - 0.5 - c.from.x, c.place.y - 0.5 - c.from.y, 1.4),
            { duration: 1000, delay: 700 + i * stagger, easing: "linear", fill: "both" }),
          el.animate([
            { scale: "1 1", rotate: "0deg" },
            { scale: "1.04 .72", rotate: `${toward * 14}deg`, offset: 0.45 },
            { scale: "1.04 .72", rotate: `${toward * 14}deg`, offset: 0.6 },
            { scale: "1 1", rotate: "0deg" },
          ], { duration: 800, delay: CROWN_LANDS + 500 + i * 110, easing: "ease-in-out" }),
        ];
      });

      const monarch = element("coronation-monarch", over);
      const home = squareCorner(winnerKing, orientation);
      placeAt(monarch, home);
      clone(kingEl, monarch, "");
      const crown = element("coronation-crown", monarch);
      crown.innerHTML = CROWN_SVG;
      const flash = element("coronation-flash", over);
      const crownY = THRONE.y + MONARCH_SCALE * (CROWN_IN_KING.top + CROWN_IN_KING.height / 2 - 0.5);
      flash.style.left = `${(THRONE.x / 8) * 100}%`;
      flash.style.top = `${(crownY / 8) * 100}%`;
      const throne = translateBy(THRONE.x - 0.5 - home.x, THRONE.y - 0.5 - home.y);

      const regalia = makeRegalia(1066, { x: THRONE.x / 8, y: crownY / 8 });
      const canvas = new CanvasAnimation(over, ms, (ctx, size, now) => drawRegalia(ctx, size, now, regalia));
      canvas.canvas.classList.add("on-top");

      const fadeAway = [{ opacity: 1 }, { opacity: 1, offset: 0.9 }, { opacity: 0 }];
      return [
        // The board's own pieces: the winner's hidden while their clones act, the loser's greyed.
        ...ours.map((el) => el.animate([{ opacity: 0 }, { opacity: 0, offset: 0.9 }, { opacity: 1 }], hold)),
        ...theirs.map((el) => el.animate([
          { filter: "none", opacity: 1 },
          { filter: "grayscale(1) brightness(.6)", opacity: 0.45, offset: at(600) },
          { filter: "grayscale(1) brightness(.6)", opacity: 0.45, offset: 0.9 },
          { filter: "none", opacity: 1 },
        ], hold)),
        veil.animate([{ opacity: 0 }, { opacity: 1, offset: at(600) }, { opacity: 1 }],
          { duration: ms, fill: "forwards" }),
        under.animate(fadeAway, { duration: ms, fill: "forwards" }),
        over.animate(fadeAway, { duration: ms, fill: "forwards" }),
        monarch.animate([
          { translate: "0 0", scale: 1 },
          { translate: "0 -25%", scale: 1.2, offset: 0.3, easing: "ease-in-out" },
          { translate: throne, scale: MONARCH_SCALE },
        ], { duration: 1700, fill: "forwards" }),
        monarch.animate([
          { filter: "drop-shadow(0 0 0 hsl(48 100% 60% / 0))" },
          { filter: "drop-shadow(0 0 1.5cqw hsl(48 100% 60% / .9))" },
        ], { duration: 600, fill: "forwards" }),
        monarch.animate([{ rotate: "y 0deg" }, { rotate: "y 360deg" }],
          { duration: 1000, delay: CROWN_LANDS + 1600, easing: "ease-in-out" }),
        crown.animate([
          { translate: "0 -700%", rotate: "-25deg", opacity: 0 },
          { opacity: 1, offset: 0.15 },
          { translate: "0 8%", rotate: "4deg", offset: CROWN_DROP.land },
          { translate: "0 -6%", rotate: "-2deg", offset: 0.88 },
          { translate: "0 0", rotate: "0deg", opacity: 1 },
        ], { duration: CROWN_DROP.duration, delay: CROWN_DROP.delay, easing: "ease-in", fill: "both" }),
        flash.animate([{ opacity: 0, scale: 0.3 }, { opacity: 0.9, scale: 1, offset: 0.25 }, { opacity: 0, scale: 1.6 }],
          { duration: 600, delay: CROWN_LANDS - 60, fill: "both" }),
        burst.animate([{ scale: 0, opacity: 0 }, { scale: 1, opacity: 0.45 }],
          { duration: 700, delay: CROWN_LANDS, easing: "ease-out", fill: "both" }),
        rays.animate([{ rotate: "0deg" }, { rotate: "40deg" }],
          { duration: ms - CROWN_LANDS, delay: CROWN_LANDS, fill: "both" }),
        ...courtAnimations,
        canvas,
      ];
    },
  },
  explode: {
    name: "Exploding board",
    play({ under, over }, { pieces, winnerKing, loserKing, orientation, cgBoard, coords, boardEl }) {
      const ms = EXPLODE_MS;
      const off = (t) => t / ms;
      const random = seededRandom(1812);
      over.classList.add("unclipped", "exploding");
      const epicentre = squareCorner(loserKing, orientation);
      epicentre.x += 0.5;
      epicentre.y += 0.5;
      const look = getComputedStyle(cgBoard);
      const riders = new Map(pieces.filter((el) => el.cgKey !== winnerKing).map((el) => {
        const corner = squareCorner(el.cgKey, orientation);
        return [`${corner.x},${corner.y}`, el];
      }));

      const stars = makeStars(random);
      const voidLayer = new CanvasAnimation(under, ms, (ctx, size, now) => drawVoid(ctx, size, now, stars));
      const maxDist = Math.max(...[0, 7].flatMap((x) => [0, 7].map((y) =>
        Math.hypot(x + 0.5 - epicentre.x, y + 0.5 - epicentre.y))));

      const tiles = Array.from({ length: 64 }, (_, i) => {
        const col = i % 8, row = Math.floor(i / 8);
        const tile = element("explode-tile", over);
        tile.style.left = `${col * 12.5}%`;
        tile.style.top = `${row * 12.5}%`;
        // A board-sized face behind the tile's window, so any theme's background lines up.
        const face = element("explode-face", tile);
        face.style.left = `${-col * 100}%`;
        face.style.top = `${-row * 100}%`;
        for (const property of ["backgroundColor", "backgroundImage", "backgroundSize",
          "backgroundRepeat", "backgroundPosition"]) face.style[property] = look[property];
        const rider = riders.get(`${col},${row}`);
        if (rider) {
          const piece = document.createElement("piece");
          piece.className = rider.className;
          tile.append(piece);
          if (rider.cgKey === loserKing) piece.animate([
            { filter: "drop-shadow(0 0 0 rgb(255 40 0 / 0))", scale: 1 },
            { filter: "drop-shadow(0 0 1.5cqw rgb(255 40 0 / 1))", scale: 1.15 },
          ], { duration: BLAST_AT / 4, iterations: 4, direction: "alternate" });
        }
        const flight = tileFlight(col, row, epicentre, maxDist, random);
        return tile.animate(flightFrames(flight, off), { duration: ms, easing: "linear" });
      });

      const king = document.createElement("piece");
      const kingEl = pieces.find((el) => el.cgKey === winnerKing);
      king.className = `${kingEl.className} explode-king`;
      const home = squareCorner(winnerKing, orientation);
      king.style.left = `${home.x * 12.5}%`;
      king.style.top = `${home.y * 12.5}%`;
      over.append(king);

      const flash = element("explode-flash", over);
      flash.style.setProperty("--x", `${(epicentre.x / 8) * 100}%`);
      flash.style.setProperty("--y", `${(epicentre.y / 8) * 100}%`);
      const ring = element("explode-ring", over);
      ring.style.left = `${(epicentre.x / 8) * 100}%`;
      ring.style.top = `${(epicentre.y / 8) * 100}%`;
      const fire = makeBlast(random, { x: epicentre.x / 8, y: epicentre.y / 8 });
      const sparks = new CanvasAnimation(over, ms, (ctx, size, now) => drawBlast(ctx, size, now, fire));
      sparks.canvas.classList.add("on-top");

      const glow = "drop-shadow(0 0 2cqw hsl(48 100% 60% / .95))";
      const dark = "drop-shadow(0 0 0 hsl(48 100% 60% / 0))";
      const bob = [];
      for (let t = BLAST_AT + 1100, up = true; t < REWIND_AT + 600; t += 650, up = !up)
        bob.push({
          translate: translateBy(3 - home.x, 3 - home.y + (up ? -0.12 : 0.04)),
          scale: 1.6, filter: glow, offset: off(t), easing: "ease-in-out",
        });
      const hidden = [{ opacity: 0 }, { opacity: 0, offset: 0.95 }, { opacity: 1 }];

      return [
        ...pieces.map((el) => el.animate(hidden, { duration: ms })),
        ...coords.map((el) => el.animate(hidden, { duration: ms })),
        ...tiles,
        voidLayer,
        sparks,
        king.animate([
          { translate: "0 0", scale: 1, filter: dark },
          { translate: "0 0", scale: 1, filter: dark, offset: off(BLAST_AT), easing: "ease-out" },
          ...bob,
          { translate: "0 0", scale: 1, filter: dark, offset: off(REWIND_AT + FLIGHT) },
          { translate: "0 0", scale: 1, filter: dark },
        ], { duration: ms }),
        boardEl.animate([
          { translate: "0 0" }, { translate: "-0.3% 0.2%" }, { translate: "0.4% -0.3%" },
          { translate: "-0.6% -0.4%" }, { translate: "0.8% 0.6%" }, { translate: "-1% 0.4%" },
          { translate: "1.2% -0.8%" }, { translate: "-3% 2%", offset: 0.75 }, { translate: "2.5% -2%" },
          { translate: "-1% 1%" }, { translate: "0 0" },
        ], { duration: BLAST_AT + 350, easing: "linear" }),
        flash.animate([{ opacity: 0 }, { opacity: 1, offset: 0.1 }, { opacity: 0 }],
          { duration: 600, delay: BLAST_AT, fill: "both" }),
        ring.animate([{ scale: 0, opacity: 1 }, { scale: 9, opacity: 0 }],
          { duration: 800, delay: BLAST_AT, easing: "ease-out", fill: "both" }),
      ];
    },
  },
  standees: {
    name: "Standees",
    play({ over }, { centre, pieces, winnerKing, loserKing, orientation, cgBoard, coords, boardEl }) {
      const ms = STAND_MS;
      const zoom = standZoom(centre);
      const camera = (t) => standCamera(t, zoom);
      const lift = (t) => camera(t).tilt / STAND_TILT;
      const kingEl = pieces.find((el) => el.cgKey === winnerKing);
      const winner = kingEl.classList.contains("white") ? "white" : "black";
      const { stage, lines, flash } = standStage(over, centre);
      const floor = floorCopy(cgBoard, coords, orientation);
      stage.append(floor);
      // Once down, the mated king stops turning to face the camera, and lies still on the floor.
      const fallenOrbit = camera(STAND.topple).orbit;
      const cheer = {
        ms, cheer: STAND.cheer, glow: [STAND.tilted, STAND.drift, STAND.flat],
        dim: [STAND.topple, STAND.toppled, STAND.drift, STAND.flat],
      };

      const standees = pieces.flatMap((source, index) => {
        const corner = squareCorner(source.cgKey, orientation);
        const mated = source.cgKey === loserKing;
        const standee = element("standee", stage);
        standee.style.left = `${corner.x * 12.5}%`;
        standee.style.top = `${corner.y * 12.5}%`;
        const holder = mated ? element("standee-topple", standee) : standee;
        const piece = document.createElement("piece");
        piece.className = source.className;
        holder.append(piece);
        const shadow = element("standee-shadow", floor);
        shadow.style.left = `${(corner.x + 0.5) * 12.5}%`;
        shadow.style.top = `${(corner.y + 0.88) * 12.5}%`;
        const kind = source === kingEl ? "king" : source.classList.contains(winner) ? "winner" : "loser";
        return [
          standee.animate(sampleFrames(ms, (t) => {
            const c = camera(t);
            return billboard(c.tilt, mated && t >= STAND.topple ? fallenOrbit * lift(t) : c.orbit);
          }), { duration: ms }),
          shadow.animate(sampleFrames(ms, (t) =>
            ({ opacity: 0.6 * lift(t) * (mated ? 1 - toppleFall(t) : 1) })), { duration: ms }),
          ...(mated ? [holder.animate(sampleFrames(ms, (t) => ({
            transform: `rotateX(${camera(t).tilt * toppleFall(t)}deg) rotateZ(${toppleWobble(t)}deg)`,
          })), { duration: ms })] : []),
          ...cheerAnimations(piece, kind, { ...cheer, index }),
        ];
      });

      return [
        stage.animate(sampleFrames(ms, (t) => stageFrame(camera(t), centre)), { duration: ms }),
        ...standees,
        ...standFinish({ ms, flat: STAND.flat, lines, flash, over, boardEl }),
      ];
    },
  },
  blocks: {
    name: "Rising blocks",
    // `flashAt`: when the opening flash comes (after Inverting sunburst's impact frames).
    play({ over }, { centre, pieces, winnerKing, loserKing, orientation, cgBoard, coords, boardEl }, { flashAt = 0 } = {}) {
      const ms = BLOCK_MS;
      const zoom = standZoom(centre);
      const camera = (t) => standCamera(t, zoom, BLOCK);
      const lift = (t) => camera(t).tilt / STAND_TILT;
      const kingEl = pieces.find((el) => el.cgKey === winnerKing);
      const winner = kingEl.classList.contains("white") ? "white" : "black";
      const { stage, lines, flash } = standStage(over, centre);
      const floor = floorCopy(cgBoard, coords, orientation);
      const random = seededRandom(1947);
      const winnerAt = squareCorner(winnerKing, orientation);
      const loserAt = squareCorner(loserKing, orientation);
      const riders = new Map(pieces.map((el) => {
        const corner = squareCorner(el.cgKey, orientation);
        return [`${corner.x},${corner.y}`, el];
      }));
      const farthest = Math.max(...[0, 7].flatMap((x) => [0, 7].map((y) => Math.hypot(x - winnerAt.x, y - winnerAt.y))));
      const cheer = {
        ms, cheer: BLOCK.cheer, glow: [BLOCK.tilted, BLOCK.sink, BLOCK.flat],
        dim: [BLOCK.pit, BLOCK.pit + BLOCK.pitFor, BLOCK.sink, BLOCK.drift],
      };

      const blocks = Array.from({ length: 64 }, (_, i) => {
        const col = i % 8, row = Math.floor(i / 8);
        const pit = col === loserAt.x && row === loserAt.y;
        const podium = col === winnerAt.x && row === winnerAt.y;
        const fromLoser = Math.hypot(col - loserAt.x, row - loserAt.y);
        const fromWinner = Math.hypot(col - winnerAt.x, row - winnerAt.y);
        const b = {
          pit,
          height: pit ? BLOCK_PIT : podium ? BLOCK_PODIUM : 0.12 + 0.6 * random(),
          phase: 2 * Math.PI * random(),
          up: pit ? BLOCK.pit : BLOCK.rise + BLOCK.riseStep * fromLoser,
          riseFor: pit ? BLOCK.pitFor : BLOCK.riseFor,
          // The far side settles first, the winner's podium last.
          down: BLOCK.sink + BLOCK.sinkSpread * (1 - fromWinner / farthest),
        };
        const { block, top } = makeBlock(stage, floor, col, row);
        const handles = [block.animate(blockFrames(b, ms), { duration: ms })];

        const source = riders.get(`${col},${row}`);
        if (!source) return handles;
        const { standee, piece, shadow } = blockRider(block, top, source);
        const kind = source === kingEl ? "king" : source.classList.contains(winner) ? "winner" : "loser";
        return [
          ...handles,
          standee.animate(sampleFrames(ms, (t) => {
            const c = camera(t);
            return billboard(c.tilt, c.orbit);
          }), { duration: ms }),
          shadow.animate(sampleFrames(ms, (t) => ({ opacity: 0.6 * lift(t) })), { duration: ms }),
          ...cheerAnimations(piece, kind, { ...cheer, index: i }),
        ];
      });

      return [
        stage.animate(sampleFrames(ms, (t) => stageFrame(camera(t), centre)), { duration: ms }),
        ...blocks.flat(),
        ...standFinish({ ms, flat: BLOCK.flat, lines, flash, over, boardEl, flashAt }),
      ];
    },
  },
  burst: {
    name: "Inverting sunburst",
    play(layers, ctx) {
      const ms = BLOCK_MS;
      const at = (t) => t / ms;
      const blocks = ANIMATIONS.blocks.play(layers, ctx, { flashAt: 170 });
      const { over } = layers;
      // Over the stage, under the flash.
      const flash = over.querySelector(".standee-flash");
      const fans = [["", 110], ["counter", -80]].map(([kind, turn]) => {
        const fan = element(`burst-rays ${kind}`, over);
        over.insertBefore(fan, flash);
        return [
          fan.animate([
            { opacity: 0 }, { opacity: 0, offset: at(BURST_RAYS.in) }, { opacity: 1, offset: at(BURST_RAYS.on) },
            { opacity: 1, offset: at(BURST_RAYS.off) }, { opacity: 0, offset: at(BURST_RAYS.out) }, { opacity: 0 },
          ], { duration: ms }),
          fan.animate([{ rotate: "0deg" }, { rotate: `${turn}deg` }], { duration: ms }),
        ];
      });
      return [...blocks, ...fans.flat(), ...impactFrames(over, BURST_HITS, ms)];
    },
  },
  stairs: {
    name: "Throne stairs",
    play({ over }, { centre, pieces, winnerKing, orientation, cgBoard, coords, boardEl }) {
      const ms = STAIRS_MS;
      const at = (t) => t / ms;
      // Look from the board's centre towards the king, so the stairs climb away up the screen.
      const facing = (Math.atan2(0.5 - centre.y, 0.5 - centre.x) * 180) / Math.PI;
      const base = ((((90 - facing) % 360) + 540) % 360) - 180;
      const look = { tilt: STAIRS_TILT, orbit: [base - 18, base + 18], zoom: [1.2, 1.3] };
      const zoom = standZoom(centre, look);
      const camera = (t) => standCamera(t, zoom, STAIRS, look);
      const lift = (t) => camera(t).tilt / STAIRS_TILT;
      const kingEl = pieces.find((el) => el.cgKey === winnerKing);
      const winner = kingEl.classList.contains("white") ? "white" : "black";
      const { stage, lines, flash } = standStage(over, centre);
      const floor = floorCopy(cgBoard, coords, orientation);
      const kingAt = squareCorner(winnerKing, orientation);
      const riders = new Map(pieces.map((el) => {
        const corner = squareCorner(el.cgKey, orientation);
        return [`${corner.x},${corner.y}`, el];
      }));
      const steps = (col, row) => Math.max(Math.abs(col - kingAt.x), Math.abs(row - kingAt.y));
      const top = Math.max(...[0, 7].flatMap((x) => [0, 7].map((y) => steps(x, y))));
      const step = Math.min(STAIR_STEP, 1.9 / top);

      // Hold the king's head (and the crown) at STAIRS_HEAD_AT down the screen.
      const head = (down) => stagePoint(camera(STAIRS_LANDS), centre, {
        x: (kingAt.x + 0.5) / 8, y: (kingAt.y + 0.9) / 8, z: (top * step) / 8,
        up: (STAIRS_HEAD * STAIR_KING_SCALE) / 8,
      }, down);
      const guess = head(0);
      const down = (STAIRS_HEAD_AT - guess.y) / guess.s;
      const crownAt = head(down);

      let bowed = 0;
      const blocks = Array.from({ length: 64 }, (_, i) => {
        const col = i % 8, row = Math.floor(i / 8);
        const from = steps(col, row);
        const { block, top: blockTop } = makeBlock(stage, floor, col, row);
        const up = STAIRS.rise + STAIRS.riseStep * from;
        const sinks = STAIRS.sink + STAIRS.sinkStep * (top - from);
        const handles = [block.animate(stepFrames((top - from) * step, up, sinks, ms), { duration: ms })];

        const source = riders.get(`${col},${row}`);
        if (!source) return handles;
        const { standee, piece, shadow } = blockRider(block, blockTop, source);
        handles.push(
          standee.animate(sampleFrames(ms, (t) => {
            const c = camera(t);
            return billboard(c.tilt, c.orbit);
          }), { duration: ms }),
          shadow.animate(sampleFrames(ms, (t) => ({ opacity: 0.6 * lift(t) })), { duration: ms }),
        );
        if (source === kingEl) {
          // The king and his crown grow together, from his feet.
          const regal = element("stairs-king", standee);
          regal.append(piece);
          const crown = element("coronation-crown", regal);
          crown.innerHTML = CROWN_SVG;
          return [
            ...handles,
            regal.animate([
              { scale: 1 }, { scale: 1, offset: at(STAIRS.grow), easing: BACK_OUT },
              { scale: STAIR_KING_SCALE, offset: at(STAIRS.grow + STAIRS.growFor) },
              { scale: STAIR_KING_SCALE, offset: at(STAIRS.drift), easing: "ease-in" },
              { scale: 1, offset: at(STAIRS.flat) }, { scale: 1 },
            ], { duration: ms }),
            crown.animate([
              { translate: "0 -700%", rotate: "-25deg" },
              { translate: "0 8%", rotate: "4deg", offset: STAIRS_CROWN.land },
              { translate: "0 -6%", rotate: "-2deg", offset: 0.88 },
              { translate: "0 0", rotate: "0deg" },
            ], { duration: STAIRS_CROWN.duration, delay: STAIRS_CROWN.delay, easing: "ease-in", fill: "backwards" }),
            crown.animate([
              { opacity: 0 }, { opacity: 0, offset: at(STAIRS_CROWN.delay) },
              { opacity: 1, offset: at(STAIRS_CROWN.delay + 0.15 * STAIRS_CROWN.duration) },
              { opacity: 1, offset: at(STAIRS.flat - 250) }, { opacity: 0, offset: at(STAIRS.flat) }, { opacity: 0 },
            ], { duration: ms }),
            kingGlow(piece, ms, [STAIRS.grow + STAIRS.growFor, STAIRS.drift, STAIRS.flat]),
          ];
        }
        if (!source.classList.contains(winner))
          return [...handles, loserDim(piece, ms, [STAIRS.tilted, STAIRS.tilted + 400, STAIRS.drift, STAIRS.flat])];
        // His side bows, in a wave out from him.
        piece.style.transformOrigin = "50% 90%";
        const bow = STAIRS.bow + STAIRS.bowStep * from + 20 * bowed++;
        return [...handles, piece.animate([
          { scale: "1 1" }, { scale: "1.08 .68", offset: 0.35, easing: "ease-in-out" },
          { scale: "1.08 .68", offset: 0.6, easing: "ease-in-out" }, { scale: "1 1" },
        ], { duration: STAIRS.bowFor, delay: bow })];
      });

      // Behind it all, a sunburst round the crown as it lands; over it all, a flash and sparks.
      const burst = element("sunburst stairs-sunburst", lines.parentElement);
      const crownFlash = element("coronation-flash", over);
      for (const el of [burst, crownFlash]) {
        el.style.left = `${crownAt.x * 100}%`;
        el.style.top = `${crownAt.y * 100}%`;
      }
      element("rays", burst);
      element("glow", burst);
      const regalia = makeRegalia(1953, crownAt, { lands: STAIRS_LANDS, end: STAIRS.flat });
      const sparks = new CanvasAnimation(over, ms, (ctx, size, now) => drawRegalia(ctx, size, now, regalia));
      sparks.canvas.classList.add("on-top");

      return [
        stage.animate(sampleFrames(ms, (t) => stageFrame(camera(t), centre, down)), { duration: ms }),
        ...blocks.flat(),
        burst.animate([
          { scale: 0, opacity: 0, rotate: "0deg" },
          { scale: 0, opacity: 0, rotate: "0deg", offset: at(STAIRS_LANDS), easing: "ease-out" },
          { scale: 1, opacity: 0.6, offset: at(STAIRS_LANDS + 700) },
          { scale: 1, opacity: 0.6, offset: at(STAIRS.drift) },
          { scale: 1, opacity: 0, rotate: "50deg", offset: at(STAIRS.drift + 400) }, { scale: 1, opacity: 0, rotate: "50deg" },
        ], { duration: ms }),
        crownFlash.animate([{ opacity: 0, scale: 0.3 }, { opacity: 0.9, scale: 1, offset: 0.25 }, { opacity: 0, scale: 1.6 }],
          { duration: 600, delay: STAIRS_LANDS - 60, fill: "both" }),
        sparks,
        ...standFinish({ ms, flat: STAIRS.flat, lines, flash, over, boardEl }),
      ];
    },
  },
  shatter: {
    name: "Shatter and rewind",
    play({ over }, { pieces, winnerKing, loserKing, orientation, cgBoard, coords, boardEl }) {
      const ms = SHATTER_MS;
      const at = (t) => t / ms;
      const random = seededRandom(1989);
      const e = squareCorner(loserKing, orientation);
      e.x += 0.5;
      e.y += 0.5;
      const { shards, cracks } = fracture(e, random);
      const inBoard = (v) => `${(v / 8) * 100}%`;

      // The void the shards leave, then the shards: each a window, cut to its outline, onto a copy
      // of the board and its pieces (but the winning king, who stays whole).
      const voidEl = element("shatter-void", over);
      voidEl.style.setProperty("--at", `${inBoard(e.x)} ${inBoard(e.y)}`);
      const space = element("shatter-space", over);
      const picture = boardPicture(cgBoard, coords, orientation, pieces.filter((el) => el.cgKey !== winnerKing));
      const flights = shards.map((poly) => ({ poly, ...shardFlight(poly, e, random, ms) }))
        .sort((a, b) => a.depth - b.depth);
      const shardAnimations = flights.map(({ poly, centre, frames }) => {
        const xs = poly.map((p) => p[0]), ys = poly.map((p) => p[1]);
        const left = Math.min(...xs), top = Math.min(...ys);
        const w = Math.max(...xs) - left, h = Math.max(...ys) - top;
        const shard = element("shatter-shard", space);
        Object.assign(shard.style, {
          left: inBoard(left), top: inBoard(top), width: inBoard(w), height: inBoard(h),
          clipPath: `polygon(${poly.map(([x, y]) => `${((x - left) / w) * 100}% ${((y - top) / h) * 100}%`).join(", ")})`,
          transformOrigin: `${((centre[0] - left) / w) * 100}% ${((centre[1] - top) / h) * 100}%`,
        });
        const face = picture.cloneNode(true);
        Object.assign(face.style, {
          left: `${(-left / w) * 100}%`, top: `${(-top / h) * 100}%`,
          width: `${(8 / w) * 100}%`, height: `${(8 / h) * 100}%`,
        });
        shard.append(face);
        return shard.animate(frames, { duration: ms });
      });

      const crackLayer = new CanvasAnimation(over, ms, (ctx, size, now) => {
        const t = now * 1000;
        const reach = Math.max(...[0, 8].flatMap((x) => [0, 8].map((y) => Math.hypot(x - e.x, y - e.y))));
        if (t < SHATTER.burst)
          drawCracks(ctx, size, e, cracks, reach * easeOutCubic(clamp01((t - SHATTER.crack) / (SHATTER.cracked - SHATTER.crack))));
        else if (t >= SHATTER.whole)
          drawCracks(ctx, size, e, cracks, reach * (1 - clamp01((t - SHATTER.whole) / (SHATTER.healed - SHATTER.whole))));
      });
      crackLayer.canvas.classList.add("on-top");

      // The mated king throbs red; the winning king floats to the middle and back, glowing.
      const throb = element("shatter-throb", over);
      throb.style.left = inBoard(e.x);
      throb.style.top = inBoard(e.y);
      const kingAt = squareCorner(winnerKing, orientation);
      const king = element("shatter-king", over);
      king.style.left = inBoard(kingAt.x);
      king.style.top = inBoard(kingAt.y);
      const glow = element("shatter-glow", king);
      const kingPiece = document.createElement("piece");
      kingPiece.className = pieces.find((el) => el.cgKey === winnerKing).className;
      king.append(kingPiece);
      const middle = translateBy(3.5 - kingAt.x, 3.5 - kingAt.y);

      // The tape rewinding: scan lines, a tracking band rolling up, a blinking REWIND, then PLAY.
      const vhs = element("vhs", over);
      element("vhs-lines", vhs);
      const band = element("vhs-band", vhs);
      const rewinding = element("vhs-label", vhs);
      rewinding.textContent = "◀◀ REWIND";
      const playing = element("vhs-label", over);
      playing.textContent = "▶ PLAY";
      const tape = SHATTER.rewind - 150;
      const blink = Array.from({ length: Math.ceil((SHATTER.whole - tape) / 250) }, (_, i) => tape + 250 * i);

      const flashEl = element("shatter-flash", over);
      const shake = (delay, by) => boardEl.animate([
        { translate: "0 0" }, { translate: `${-by}% ${by * 0.6}%` }, { translate: `${by * 0.8}% ${-by * 0.8}%` },
        { translate: `${-by * 0.5}% ${-by * 0.4}%` }, { translate: "0 0" },
      ], { duration: 320, delay, easing: "linear" });
      const shown = (from, to, opacity = 1) => [
        { opacity: 0 }, { opacity: 0, offset: at(from) }, { opacity, offset: at(from) },
        { opacity, offset: at(to) }, { opacity: 0, offset: at(to) }, { opacity: 0, offset: 1 },
      ];

      return [
        voidEl.animate(shown(SHATTER.burst, SHATTER.whole), { duration: ms }),
        ...shardAnimations,
        crackLayer,
        throb.animate([
          { opacity: 0, scale: 0.6 }, { opacity: 0.9, scale: 1, offset: at(180) }, { opacity: 0.25, scale: 0.8, offset: at(450) },
          { opacity: 1, scale: 1.15, offset: at(750) }, { opacity: 0.4, scale: 0.9, offset: at(SHATTER.burst) },
          { opacity: 0, scale: 1.6, offset: at(SHATTER.burst + 200) }, { opacity: 0, scale: 1.6 },
        ], { duration: ms }),
        king.animate([
          { translate: "0 0", scale: 1 }, { translate: "0 0", scale: 1, offset: at(SHATTER.burst + 100), easing: "ease-out" },
          { translate: middle, scale: 1.6, offset: at(SHATTER.burst + 800) },
          { translate: middle, scale: 1.6, offset: at(SHATTER.rewind + 200), easing: "ease-in-out" },
          { translate: "0 0", scale: 1, offset: at(SHATTER.whole) }, { translate: "0 0", scale: 1 },
        ], { duration: ms }),
        glow.animate([
          { opacity: 0 }, { opacity: 0, offset: at(SHATTER.burst) }, { opacity: 1, offset: at(SHATTER.burst + 400) },
          { opacity: 1, offset: at(SHATTER.rewind) }, { opacity: 0, offset: at(SHATTER.whole) }, { opacity: 0 },
        ], { duration: ms }),
        vhs.animate(shown(tape, SHATTER.whole), { duration: ms }),
        band.animate([
          { translate: "0 900%" }, { translate: "0 900%", offset: at(tape) }, { translate: "0 -100%", offset: at(tape + 500) },
          { translate: "0 900%", offset: at(tape + 500) }, { translate: "0 -100%", offset: at(tape + 1000) },
          { translate: "0 900%", offset: at(tape + 1000) }, { translate: "0 900%" },
        ], { duration: ms }),
        rewinding.animate([
          { opacity: 1 }, ...blink.flatMap((t, i) => [{ opacity: i % 2, offset: at(t) }, { opacity: 1 - (i % 2), offset: at(t) }]),
          { opacity: 1 },
        ], { duration: ms }),
        playing.animate(shown(SHATTER.whole, SHATTER.gone), { duration: ms }),
        flashEl.animate([
          { opacity: 0 }, { opacity: 0, offset: at(SHATTER.whole) }, { opacity: 0.85, offset: at(SHATTER.whole + 20) },
          { opacity: 0, offset: at(SHATTER.whole + 320) }, { opacity: 0 },
        ], { duration: ms }),
        ...impactFrames(over, [SHATTER.burst], ms, { x: e.x / 8, y: e.y / 8 }),
        shake(SHATTER.burst, 2.5),
        shake(SHATTER.whole, 1.2),
        // Once whole, the shards are the board: the layer can go at once.
        over.animate([{ opacity: 1 }, { opacity: 1, offset: at(SHATTER.gone) }, { opacity: 0, offset: at(SHATTER.gone) }, { opacity: 0 }],
          { duration: ms, fill: "forwards" }),
      ];
    },
  },
  sketch: {
    name: "Pencil sketch",
    play({ over }, { pieces, winnerKing, loserKing, orientation, cgBoard }) {
      const ms = SKETCH_MS;
      const at = (t) => t / ms;
      const kingEl = pieces.find((el) => el.cgKey === winnerKing);
      const k = squareCorner(winnerKing, orientation);
      const l = squareCorner(loserKing, orientation);
      const sketch = element("sketch", over);

      // Drawn once, off the main show: the board in pencil, the winning king in colour.
      let url = null, cancelled = false;
      (async () => {
        const n = Math.round(Math.min(560, Math.max(320, cgBoard.clientWidth * devicePixelRatio)));
        const { canvas, shade, king } = await paintBoard(n, { cgBoard, pieces, orientation, skip: kingEl });
        pencilled(canvas, shade).getContext("2d").drawImage(king, (k.x * n) / 8, (k.y * n) / 8, n / 8, n / 8);
        const blob = await new Promise((resolve) => canvas.toBlob(resolve));
        if (cancelled) return;
        url = URL.createObjectURL(blob);
        sketch.style.setProperty("--sketch", `url(${url})`);
      })().catch((err) => console.warn("Pencil sketch:", err));

      const order = sketchOrder();
      const drawnAt = (i) => SKETCH.start + SKETCH.step * i;
      const tiles = order.map(({ col, row, i }) => {
        const tile = element("sketch-tile", sketch);
        tile.style.left = `${col * 12.5}%`;
        tile.style.top = `${row * 12.5}%`;
        tile.style.backgroundPosition = `${-col * 12.5}cqw ${-row * 12.5}cqw`;
        const back = SKETCH.colour + SKETCH.colourStep * Math.hypot(col - k.x, row - k.y);
        return tile.animate([
          { opacity: 0 }, { opacity: 0, offset: at(drawnAt(i)) }, { opacity: 1, offset: at(drawnAt(i) + SKETCH.fadeIn) },
          { opacity: 1, offset: at(back) }, { opacity: 0, offset: at(back + SKETCH.colourFor) }, { opacity: 0 },
        ], { duration: ms });
      });

      // The red marks, in squares: a rough ring round the winning king, a cross on the mated one.
      const random = seededRandom(1874);
      const ring = Array.from({ length: 25 }, (_, j) => {
        const a = -1.9 + (j / 24) * 2.3 * Math.PI;
        const r = 0.72 + 0.06 * random() + 0.03 * j / 24;
        return [k.x + 0.5 + r * Math.cos(a), k.y + 0.5 + r * 0.9 * Math.sin(a)];
      });
      const cross = [[l.x + 0.15, l.y + 0.15], [l.x + 0.85, l.y + 0.88], [l.x + 0.86, l.y + 0.12], [l.x + 0.12, l.y + 0.86]];
      const marks = document.createElementNS("http://www.w3.org/2000/svg", "svg");
      marks.setAttribute("viewBox", "0 0 8 8");
      marks.classList.add("sketch-marks");
      const pt = ([x, y]) => `${x.toFixed(3)} ${y.toFixed(3)}`;
      marks.innerHTML = `<path pathLength="1" d="M${ring.map(pt).join(" L")}"/>` +
        `<path pathLength="1" d="M${pt(cross[0])} L${pt(cross[1])} M${pt(cross[2])} L${pt(cross[3])}"/>`;
      sketch.append(marks);
      const [ringPath, crossPath] = marks.querySelectorAll("path");
      const stroke = (path, from, to) => path.animate([
        { strokeDashoffset: 1 }, { strokeDashoffset: 1, offset: at(from) }, { strokeDashoffset: 0, offset: at(to) },
        { strokeDashoffset: 0 },
      ], { duration: ms });

      return [
        ...tiles,
        stroke(ringPath, SKETCH.ring, SKETCH.ring + SKETCH.ringFor),
        stroke(crossPath, SKETCH.cross, SKETCH.cross + SKETCH.crossFor),
        marks.animate([{ opacity: 1 }, { opacity: 1, offset: at(SKETCH.colour) }, { opacity: 0, offset: at(SKETCH.colour + 500) }, { opacity: 0 }],
          { duration: ms }),
        {
          cancel() { cancelled = true; if (url) URL.revokeObjectURL(url); },
          pause() {}, currentTime: 0, endTime: 0,
        },
      ];
    },
  },
  cutin: {
    name: "Super cut-in",
    play({ over }, { pieces, winnerKing, centre, boardEl }) {
      const ms = CUTIN_MS;
      const at = (t) => t / ms;
      const kingEl = pieces.find((el) => el.cgKey === winnerKing);
      const winner = kingEl.classList.contains("white") ? "white" : "black";
      const veil = element("cutin-veil", over);
      const flash = element("cutin-flash", over);
      flash.style.left = `${centre.x * 100}%`;
      flash.style.top = `${centre.y * 100}%`;

      // The banner and its edge stripes, slanted together in a frame wider than the board.
      const frame = element("cutin-frame", over);
      const edges = ["top", "bottom"].map((side) => element(`cutin-edge ${side}`, frame));
      const banner = element(`cutin ${winner}`, frame);
      const size = over.clientWidth;
      const lines = speedLines(1.5 * size, 0.34 * size, seededRandom(2016));
      lines.className = "cutin-lines";
      banner.append(lines);
      const portrait = element("cutin-portrait", banner);
      const piece = document.createElement("piece");
      piece.className = kingEl.className;
      portrait.append(piece);
      const shine = element("cutin-shine", banner);
      const words = element("cutin-words", banner);
      words.textContent = "CHECKMATE";

      const opened = (from, shut = from) => [
        { translate: from, opacity: 1 }, { translate: from, opacity: 1, offset: at(CUTIN.open), easing: "cubic-bezier(.15, .85, .3, 1)" },
        { translate: "0 0", opacity: 1, offset: at(CUTIN.opened) },
        { translate: "0 0", opacity: 1, offset: at(CUTIN.shut), easing: "ease-in" },
        { translate: shut, opacity: 0, offset: at(CUTIN.shut + CUTIN.shutFor) }, { translate: shut, opacity: 0 },
      ];
      return [
        veil.animate([
          { opacity: 0 }, { opacity: 1, offset: at(CUTIN.open) }, { opacity: 1, offset: at(CUTIN.hit) },
          { opacity: 0, offset: at(CUTIN.clear) }, { opacity: 0 },
        ], { duration: ms, fill: "forwards" }),
        flash.animate([{ opacity: 1, scale: 0.6 }, { opacity: 0, scale: 1.4, offset: at(300) }, { opacity: 0, scale: 1.4 }],
          { duration: ms, fill: "forwards" }),
        banner.animate([
          { translate: "-110% 0", scale: "1 1" },
          { translate: "-110% 0", scale: "1 1", offset: at(CUTIN.open), easing: "cubic-bezier(.15, .85, .3, 1)" },
          { translate: "0 0", scale: "1 1", offset: at(CUTIN.opened) },
          { translate: "0 0", scale: "1 1", offset: at(CUTIN.shut), easing: "ease-in" },
          { translate: "0 0", scale: "1.04 0", offset: at(CUTIN.shut + CUTIN.shutFor) }, { translate: "0 0", scale: "1 0" },
        ], { duration: ms, fill: "forwards" }),
        edges[0].animate(opened("110% 0", "-110% 0"), { duration: ms, fill: "forwards" }),
        edges[1].animate(opened("-110% 0", "110% 0"), { duration: ms, fill: "forwards" }),
        lines.animate([{ translate: "0 0" }, { translate: "-50% 0" }],
          { duration: CUTIN_LINES_LOOP, iterations: Math.ceil(CUTIN.clear / CUTIN_LINES_LOOP) }),
        portrait.animate([
          { translate: "60cqw 0" }, { translate: "60cqw 0", offset: at(CUTIN.open + 60), easing: "cubic-bezier(.2, .9, .3, 1)" },
          { translate: "0 0", offset: at(CUTIN.opened + 160) }, { translate: "-7cqw 0", offset: at(CUTIN.shut) }, { translate: "-7cqw 0" },
        ], { duration: ms }),
        words.animate([
          { opacity: 0, scale: 2.4 }, { opacity: 0, scale: 2.4, offset: at(CUTIN.words), easing: "cubic-bezier(.3, 1.4, .6, 1)" },
          { opacity: 1, scale: 1, offset: at(CUTIN.words + 130) }, { opacity: 1, scale: 1 },
        ], { duration: ms }),
        shine.animate([
          { translate: "-120% 0" }, { translate: "-120% 0", offset: at(CUTIN.shine), easing: "ease-in-out" },
          { translate: "520% 0", offset: at(CUTIN.shine + 420) }, { translate: "520% 0" },
        ], { duration: ms }),
        ...impactFrames(over, [CUTIN.hit], ms, centre),
        boardEl.animate([
          { translate: "0 0" }, { translate: "-1.5% 1%" }, { translate: "1.2% -1.2%" }, { translate: "-.6% .6%" }, { translate: "0 0" },
        ], { duration: 320, delay: CUTIN.hit, easing: "linear" }),
      ];
    },
  },
  manga: {
    name: "Manga panels",
    play({ over }, { pieces, winnerKing, loserKing, orientation, cgBoard, coords, cg }) {
      const ms = MANGA_MS;
      const at = (t) => t / ms;
      const cq = (v) => `${v * 12.5}cqw`;
      const pct = (v) => `${(v / 8) * 100}%`;
      const clip = (poly) => `polygon(${poly.map(([x, y]) => `${pct(x)} ${pct(y)}`).join(", ")})`;
      const middle = (sq) => { const c = squareCorner(sq, orientation); return [c.x + 0.5, c.y + 0.5]; };
      const move = cg.state.lastMove?.length === 2 ? cg.state.lastMove : null;
      const subjects = [move && move[1] !== loserKing ? move[1] : loserKing, loserKing, winnerKing].map(middle);
      const picture = boardPicture(cgBoard, coords, orientation, pieces);
      const page = element("manga-page", over);
      const handles = [];
      const panels = mangaPanels();
      const splits = [["-1.2%", "-1%", "-1.5deg"], ["1.2%", "-1%", "1deg"], ["0%", "1.2%", "-.6deg"]];
      const shown = (el, from, to = MANGA.back) => el.animate([
        { opacity: 0 }, { opacity: 0, offset: at(from) }, { opacity: 1, offset: at(from + 120) },
        { opacity: 1, offset: at(to) }, { opacity: 0, offset: at(to + 200) }, { opacity: 0 },
      ], { duration: ms });
      const focus = panels.map((poly, i) => {
        const panel = element("manga-panel", page);
        panel.style.clipPath = clip(poly);
        const view = element("manga-view", panel);
        view.style.clipPath = clip(insetPolygon(poly, MANGA_BORDER));
        const z = MANGA_ZOOM[i];
        const [tx, ty] = subjects[i];
        const xs = poly.map((p) => p[0]), ys = poly.map((p) => p[1]);
        const px = xs.reduce((s, v) => s + v) / xs.length, py = ys.reduce((s, v) => s + v) / ys.length;
        const fit = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
        const left = fit(px - z * tx, Math.max(...xs) - 8 * z, Math.min(...xs));
        const top = fit(py - z * ty, Math.max(...ys) - 8 * z, Math.min(...ys));
        // Shrunk by 1/z about this point, the close-up lines up with the board.
        const shot = element("manga-shot", view);
        Object.assign(shot.style, {
          left: cq(left), top: cq(top), width: cq(8 * z), height: cq(8 * z),
          transformOrigin: `${cq((-left * z) / (z - 1))} ${cq((-top * z) / (z - 1))}`,
        });
        shot.append(picture.cloneNode(true));
        const start = MANGA.shots[i], s0 = `${1 / z}`;
        handles.push(
          shot.animate([
            { scale: s0 }, { scale: s0, offset: at(start), easing: "cubic-bezier(.2, .9, .25, 1)" },
            { scale: "1", offset: at(start + MANGA.zoomFor) }, { scale: "1.05", offset: at(MANGA.back), easing: "ease-in-out" },
            { scale: s0, offset: at(MANGA.back + MANGA.backFor) }, { scale: s0 },
          ], { duration: ms }),
          panel.animate([
            { translate: "0 0", rotate: "0deg" },
            { translate: `${splits[i][0]} ${splits[i][1]}`, rotate: splits[i][2], offset: at(MANGA.split) },
            { translate: `${splits[i][0]} ${splits[i][1]}`, rotate: splits[i][2], offset: at(MANGA.close), easing: "ease-in" },
            { translate: "0 0", rotate: "0deg", offset: at(MANGA.fade) }, { translate: "0 0", rotate: "0deg" },
          ], { duration: ms, easing: "linear" }),
        );
        return { view, shot, centre: [px, py], subject: [left + z * tx, top + z * ty], zoomed: start + MANGA.zoomFor };
      });

      // Panel one: speed lines along the mating move, clear round the piece.
      const [one, two, three] = focus;
      const speed = element("manga-speed", one.view);
      if (move) {
        const [a, b] = move.map(middle);
        speed.style.setProperty("--a", `${(Math.atan2(b[0] - a[0], a[1] - b[1]) * 180) / Math.PI + 90}deg`);
      }
      speed.style.setProperty("--at", `${pct(one.subject[0])} ${pct(one.subject[1])}`);
      // Panel two: screentone and gloom, and the king starts.
      const tone = element("manga-tone", two.view);
      const gloom = element("manga-gloom", two.view);
      // Panel three: focus lines on the winning king.
      const lines = element("manga-focus", three.view);
      lines.style.setProperty("--at", `${pct(three.subject[0])} ${pct(three.subject[1])}`);

      const word = (className, text, [x, y]) => {
        const el = element(className, page);
        el.textContent = text;
        el.style.left = pct(x);
        el.style.top = pct(y);
        return el;
      };
      const pop = (el, from, rotate) => el.animate([
        { opacity: 0, scale: 2.5, rotate }, { opacity: 0, scale: 2.5, rotate, offset: at(from), easing: "cubic-bezier(.3, 1.5, .6, 1)" },
        { opacity: 1, scale: 1, rotate, offset: at(from + 140) }, { opacity: 1, scale: 1, rotate, offset: at(MANGA.back) },
        { opacity: 0, scale: 1, rotate, offset: at(MANGA.back + 200) }, { opacity: 0, scale: 1, rotate },
      ], { duration: ms });
      const don = word("manga-sfx", "ドン!", [one.centre[0] + 0.9, one.centre[1] + 1.1]);
      const start = word("manga-sfx small", "!?", [two.centre[0] + 0.9, two.centre[1] - 1.2]);
      const balloon = element("manga-balloon", page);
      balloon.style.left = pct(1.75);
      balloon.style.top = pct(panels[2][0][1] + 0.95);
      balloon.innerHTML = `<svg viewBox="-1.1 -1.1 2.2 2.2" preserveAspectRatio="none" aria-hidden="true">` +
        `<polygon points="${shoutOutline(seededRandom(1952))}"/></svg><span>CHECKMATE!</span>`;

      const flash = element("manga-flash", over);
      return [
        ...handles,
        shown(speed, one.zoomed - 80), shown(tone, two.zoomed - 80), shown(gloom, two.zoomed), shown(lines, three.zoomed - 80),
        pop(don, one.zoomed + 60, "-12deg"), pop(start, two.zoomed + 60, "8deg"), pop(balloon, three.zoomed + 150, "-4deg"),
        two.shot.animate([
          { translate: "0 0" }, { translate: "-1cqw 0" }, { translate: "1cqw .4cqw" }, { translate: "-.6cqw 0" },
          { translate: ".4cqw 0" }, { translate: "0 0" },
        ], { duration: 280, delay: two.zoomed, easing: "linear" }),
        flash.animate([{ opacity: 1 }, { opacity: 0, offset: at(220) }, { opacity: 0 }], { duration: ms, fill: "forwards" }),
        over.animate([{ opacity: 1 }, { opacity: 1, offset: at(MANGA.fade) }, { opacity: 0, offset: at(MANGA.fade + 400) }, { opacity: 0 }],
          { duration: ms, fill: "forwards" }),
      ];
    },
  },
  splash: {
    name: "Paint splash",
    play({ over }, { centre, loser, pieces, winnerKing, boardEl }) {
      const ms = SPLASH_MS;
      const at = (t) => t / ms;
      const random = seededRandom(5005);
      const winner = pieces.find((el) => el.cgKey === winnerKing).classList.contains("white") ? "white" : "black";
      const colour = SPLASH_PAINT[winner];
      const from = { x: centre.x * 8, y: centre.y * 8 };
      const to = { x: loser.x * 8, y: loser.y * 8 };
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const square = over.clientWidth / 8;
      const paint = element(`splash ${winner}`, over);

      // The main splat on the mated king, then spatter round it, each further one a little later.
      const spots = [{ x: to.x, y: to.y, size: 3.2, at: SPLASH.lands }];
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * 2 * Math.PI + random() * 0.8, d = 1.7 + 1.4 * random();
        spots.push({
          x: Math.min(7.6, Math.max(0.4, to.x + d * Math.cos(a))), y: Math.min(7.4, Math.max(0.4, to.y + d * Math.sin(a))),
          size: 1.2 + 0.7 * random(), at: SPLASH.lands + SPLASH.spatter + (d - 1.7) * 90,
        });
      }
      const handles = spots.flatMap((spot, i) => {
        const { canvas, drips } = paintSplat(Math.round(spot.size * square * dpr), colour, random);
        const splat = element("splash-splat", paint);
        splat.style.width = `${spot.size * 12.5}cqw`;
        splat.style.left = `${((spot.x - spot.size / 2) / 8) * 100}%`;
        splat.style.top = `${((spot.y - spot.size / 2) / 8) * 100}%`;
        splat.append(canvas);
        const flung = i ? translateBy((to.x - spot.x) / spot.size, (to.y - spot.y) / spot.size) : "0 0";
        const pops = [
          splat.animate([
            { scale: 0.15, translate: flung, opacity: 0 }, { scale: 0.15, translate: flung, opacity: 0, offset: at(spot.at) },
            { scale: 0.5, translate: flung, opacity: 1, offset: at(spot.at + 1), easing: "cubic-bezier(.2, 1.5, .5, 1)" },
            { scale: 1, translate: "0 0", opacity: 1, offset: at(spot.at + (i ? SPLASH.spatterFor : 140)) },
            { scale: 1, translate: "0 0", opacity: 1 },
          ], { duration: ms, fill: "forwards" }),
        ];
        const runs = drips.map((drip, j) => {
          const clip = element("splash-drip", splat);
          clip.style.left = `${(0.5 + drip.x - drip.w) * 100}%`;
          clip.style.top = `${(0.5 + drip.y) * 100}%`;
          clip.style.width = `${drip.w * 200}%`;
          clip.style.height = `${drip.len * 100}%`;
          const run = element("splash-run", clip);
          const start = spot.at + SPLASH.drip + j * 140 + random() * 200;
          return run.animate([
            { translate: "0 -100%" }, { translate: "0 -100%", offset: at(start), easing: "cubic-bezier(.4, 0, .6, 1)" },
            { translate: "0 0", offset: Math.min(at(SPLASH.drain), at(start + SPLASH.dripFor * (0.7 + 0.6 * random()))) },
            { translate: "0 0" },
          ], { duration: ms, fill: "forwards" });
        });
        return [...pops, ...runs];
      });

      // The glob: swells out of the winning king and arcs over the board (bowing out towards its
      // middle, and growing as if rising to the camera) down onto the mated king.
      const glob = element(`splash-glob ${winner}`, over);
      glob.style.left = `${((from.x - 0.35) / 8) * 100}%`;
      glob.style.top = `${((from.y - 0.35) / 8) * 100}%`;
      const dx = to.x - from.x, dy = to.y - from.y, len = Math.hypot(dx, dy) || 1;
      const side = (4 - from.x) * -dy + (4 - from.y) * dx >= 0 ? 1 : -1;
      const bow = { x: (side * -dy / len) * 1.4, y: (side * dx / len) * 1.4 - 0.6 };
      const steps = 14;
      const flight = Array.from({ length: steps + 1 }, (_, i) => {
        const u = i / steps, e = u * u * (3 - 2 * u), lift = Math.sin(Math.PI * e);
        const x = dx * e + bow.x * lift, y = dy * e + bow.y * lift;
        return {
          translate: `${x * 12.5}cqw ${y * 12.5}cqw`, scale: 1 + 0.9 * Math.sin(Math.PI * u), opacity: 1,
          offset: at(SPLASH.throw + u * (SPLASH.lands - SPLASH.throw)),
        };
      });
      const globFrames = [
        { translate: "0 0", scale: 0, opacity: 1 }, { translate: "0 0", scale: 1, opacity: 1, offset: at(SPLASH.throw) },
        ...flight.slice(1), { ...flight[steps], opacity: 0, offset: at(SPLASH.lands + 1) },         { ...flight[steps], opacity: 0, offset: 1 },
      ];

      return [
        glob.animate(globFrames, { duration: ms, fill: "forwards" }),
        ...handles,
        paint.animate([
          { translate: "0 0", opacity: 1 }, { translate: "0 0", opacity: 1, offset: at(SPLASH.drain), easing: "cubic-bezier(.5, 0, .9, .6)" },
          { translate: "0 9cqw", opacity: 1, offset: at(SPLASH.fade) },
          { translate: "0 30cqw", opacity: 0, offset: at(SPLASH.gone) }, { translate: "0 30cqw", opacity: 0 },
        ], { duration: ms, fill: "forwards" }),
        boardEl.animate([
          { translate: "0 0" }, { translate: "0 1.6%" }, { translate: "-1% -.8%" }, { translate: ".6% .5%" }, { translate: "0 0" },
        ], { duration: 300, delay: SPLASH.lands, easing: "linear" }),
      ];
    },
  },
  rubik: {
    name: "Rubik's ranks",
    play({ over }, { pieces, winnerKing, loserKing, orientation, cgBoard, coords, boardEl }) {
      const middle = { x: 0.5, y: 0.5 };
      const moves = rubikMoves(squareCorner(winnerKing, orientation), squareCorner(loserKing, orientation));
      const turnAt = (i) => RUBIK.turn + i * (RUBIK.turnFor + RUBIK.turnGap);
      const scrambled = turnAt(moves.length - 1) + RUBIK.turnFor;
      const undoAt = (i) => scrambled + RUBIK.hold + (moves.length - 1 - i) * (RUBIK.undoFor + RUBIK.undoGap);
      const solved = undoAt(0) + RUBIK.undoFor;
      const times = { whip: RUBIK.whip, tilted: RUBIK.tilted, drift: solved + RUBIK.settle, flat: solved + RUBIK.settle + RUBIK.slam };
      const ms = times.flat + 450;
      const at = (t) => t / ms;
      const camera = (t) => standCamera(t, RUBIK_LOOK.zoom, times, RUBIK_LOOK);
      const { stage, lines, flash } = standStage(over, middle);
      const floor = floorCopy(cgBoard, coords, orientation);
      const riders = new Map(pieces.map((el) => {
        const corner = squareCorner(el.cgKey, orientation);
        return [corner.y * 8 + corner.x, el];
      }));

      const turns = rubikTurns(moves);
      const cubies = turns.map((touched, i) => {
        const col = i % 8, row = Math.floor(i / 8);
        const cubie = element("rubik-cubie", stage);
        cubie.style.left = `${col * 12.5}%`;
        cubie.style.top = `${row * 12.5}%`;
        const top = element("rubik-face top", cubie);
        const copy = floor.cloneNode(true);
        copy.style.left = `${-col * 100}%`;
        copy.style.top = `${-row * 100}%`;
        top.append(copy);
        const source = riders.get(i);
        if (source) {
          const piece = document.createElement("piece");
          piece.className = source.className;
          top.append(piece);
        }
        ["bottom", "north", "south", "east", "west"].forEach((side) => element(`rubik-face ${side}`, cubie));
        if (!touched.length) return null;

        // The transform with each touching move at its angle and lift, the newest first.
        const pose = (state) => touched.slice().reverse().map(({ index, pivot }) => {
          const x = pivot.x * 12.5, y = pivot.y * 12.5;
          const { angle, lift } = state(index);
          const spin = `rotate${moves[index].axis.toUpperCase()}(${angle}deg)`;
          return `translate3d(${x}cqw, ${y}cqw, ${lift * RUBIK_LIFT * 12.5}cqw) ${spin} translate3d(${-x}cqw, ${-y}cqw, 0)`;
        }).join(" ");
        // Each move's phases: (lift,) spin, (drop,) as it's made and as it's undone.
        const phases = (index) => {
          const flat = moves[index].axis === "z";
          return [[turnAt(index), RUBIK.turnFor], [undoAt(index), RUBIK.undoFor]].map(([from, span]) => {
            const lift = flat ? span * RUBIK_LIFT_FOR : 0;
            return { from, up: from + lift, down: from + span - lift, to: from + span };
          });
        };
        const stateAt = (t) => (index) => {
          const [made, undone] = phases(index);
          const lifted = [made, undone].some((p) => p.up > p.from && t >= p.up && t <= p.down);
          return { angle: t >= made.down && t < undone.down ? moves[index].angle : 0, lift: lifted ? 1 : 0 };
        };
        const all = touched.flatMap(({ index }) => phases(index));
        const stops = [...new Set([0, ...all.flatMap((p) => [p.from, p.up, p.down, p.to]), ms])].sort((a, b) => a - b);
        const easing = (t) => all.some((p) => p.up === t) ? RUBIK_SNAP
          : all.some((p) => p.from === t) ? "ease-out" : all.some((p) => p.down === t) ? "ease-in" : "linear";
        return cubie.animate(stops.map((t) => ({ transform: pose(stateAt(t)), offset: at(t), easing: easing(t) })), { duration: ms });
      }).filter(Boolean);

      return [
        stage.animate(sampleFrames(ms, (t) => stageFrame(camera(t), middle, -0.1)), { duration: ms }),
        ...cubies,
        ...impactFrames(over, [solved - 40], ms),
        ...standFinish({ ms, flat: times.flat, lines, flash, over, boardEl }),
      ];
    },
  },
  ink: {
    name: "Manga ink",
    play({ over }, { centre, pieces, winnerKing, loserKing, orientation, cgBoard, boardEl }) {
      const ms = INK_MS;
      const at = (t) => t / ms;
      const k = squareCorner(winnerKing, orientation);
      const random = seededRandom(1952);
      const charge = element("ink-charge", over);
      charge.style.left = `${centre.x * 100}%`;
      charge.style.top = `${centre.y * 100}%`;
      const page = element("ink-page", over);
      // Torn across the middle, from bottom left to top right.
      const halves = tornHalves({ x: 50, y: 50 }, random).map((clip) => {
        const half = element("ink-half", page);
        half.style.clipPath = clip;
        return half;
      });

      // Drawn once, off the main show.
      let url = null, cancelled = false;
      (async () => {
        const n = Math.round(Math.min(640, Math.max(360, cgBoard.clientWidth * devicePixelRatio)));
        const { canvas, shade } = await paintBoard(n, { cgBoard, pieces, orientation });
        inked(canvas, shade, k, random);
        const blob = await new Promise((resolve) => canvas.toBlob(resolve));
        if (cancelled) return;
        url = URL.createObjectURL(blob);
        page.style.setProperty("--ink", `url(${url})`);
      })().catch((err) => console.warn("Manga ink:", err));

      // DON!! two squares from the king towards the middle; the caption in the corner furthest from him
      // that keeps clear of both kings (it spans about three squares by two thirds of one).
      const sfx = element("ink-sfx", page);
      sfx.textContent = "ドン!!";
      const toward = (v) => v + 0.5 + (v < 4 ? 2.2 : -2.2);
      sfx.style.left = `${toward(k.x) * 12.5}%`;
      sfx.style.top = `${toward(k.y) * 12.5}%`;
      const caption = element("ink-caption", page);
      caption.textContent = "CHECKMATE";
      const l = squareCorner(loserKing, orientation);
      const covers = (c, s) =>
        (c.x ? s.x + 1 > 4.8 : s.x < 3.2) && (c.y ? s.y + 1 > 7.1 : s.y < 0.9);
      const corners = [{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 0, y: 1 }, { x: 1, y: 1 }];
      const room = (c) => Math.hypot(c.x * 7 - k.x, c.y * 7 - k.y) - (covers(c, k) || covers(c, l) ? 100 : 0);
      const spot = corners.reduce((best, c) => (room(c) > room(best) ? c : best));
      caption.classList.add(spot.x ? "right" : "left", spot.y ? "bottom" : "top");

      const slide = (dir) => [
        { translate: "0 0", rotate: "0deg" }, { translate: "0 0", rotate: "0deg", offset: at(INK.tear), easing: "cubic-bezier(.5, 0, .85, .4)" },
        { translate: `${dir * 75}cqw ${dir * 75}cqw`, rotate: `${dir * -6}deg`, offset: at(INK.torn) },
        { translate: `${dir * 75}cqw ${dir * 75}cqw`, rotate: `${dir * -6}deg` },
      ];
      return [
        charge.animate([
          { opacity: 0, scale: 0.3, easing: "ease-in" }, { opacity: 1, scale: 1.4, offset: at(INK.charge) },
          { opacity: 0, scale: 1.4, offset: at(INK.charge + 1) }, { opacity: 0, scale: 1.4 },
        ], { duration: ms, fill: "forwards" }),
        page.animate([
          { opacity: 0, scale: 1.12 }, { opacity: 0, scale: 1.12, offset: at(INK.slam) },
          { opacity: 1, scale: 1.12, offset: at(INK.slam), easing: "cubic-bezier(.2, 1.3, .5, 1)" },
          { opacity: 1, scale: 1, offset: at(INK.slam + INK.slamFor) }, { opacity: 1, scale: 1 },
        ], { duration: ms, fill: "forwards" }),
        halves[0].animate(slide(-1), { duration: ms, fill: "forwards" }),
        halves[1].animate(slide(1), { duration: ms, fill: "forwards" }),
        sfx.animate([
          { opacity: 0, scale: 3 }, { opacity: 0, scale: 3, offset: at(INK.sfx), easing: "cubic-bezier(.2, 1.4, .5, 1)" },
          { opacity: 1, scale: 1, offset: at(INK.sfx + 180), easing: "linear" },
          { opacity: 1, scale: 1.08, offset: at(INK.clear) }, { opacity: 0, scale: 1.3, offset: at(INK.clear + 150) },
          { opacity: 0, scale: 1.3 },
        ], { duration: ms, fill: "forwards" }),
        caption.animate([
          { opacity: 0, translate: "0 -1.5cqw" }, { opacity: 0, translate: "0 -1.5cqw", offset: at(INK.caption), easing: "ease-out" },
          { opacity: 1, translate: "0 0", offset: at(INK.caption + 200) },
          { opacity: 1, translate: "0 0", offset: at(INK.clear) }, { opacity: 0, translate: "0 0", offset: at(INK.clear + 150) },
          { opacity: 0, translate: "0 0" },
        ], { duration: ms, fill: "forwards" }),
        ...impactFrames(over, [INK.slam], ms, centre),
        boardEl.animate([
          { translate: "0 0" }, { translate: "-1.4% 1.2%" }, { translate: "1.1% -1%" }, { translate: "-.5% .5%" }, { translate: "0 0" },
        ], { duration: 300, delay: INK.slam, easing: "linear" }),
        {
          cancel() { cancelled = true; if (url) URL.revokeObjectURL(url); },
          pause() {}, currentTime: 0, endTime: 0,
        },
      ];
    },
  },
  pixel: {
    name: "8-bit",
    play({ over }, { pieces, winnerKing, loserKing, orientation, cgBoard }) {
      const ms = PIXEL_MS;
      const at = (t) => t / ms;
      const k = squareCorner(winnerKing, orientation);
      const l = squareCorner(loserKing, orientation);
      const kingEl = pieces.find((el) => el.cgKey === winnerKing);
      const loserEl = pieces.find((el) => el.cgKey === loserKing);
      // Lengths in screen pixels.
      const sp = (v) => `${(v * 100) / SCREEN}cqw`;
      const canvas = (className, parent, w, h = w) => {
        const el = Object.assign(document.createElement("canvas"), { className, width: w, height: h });
        parent.append(el);
        return el;
      };
      const show = (el, spans) => el.animate(shownDuring(spans, ms), { duration: ms, fill: "forwards" });
      const [c1, c2, c3] = PIXEL.crunch, [b1, b2, b3] = PIXEL.back;
      const frames = [
        { el: canvas("pixel-frame", over, 64), spans: [[c1, c2], [b3, PIXEL.done]] },
        { el: canvas("pixel-frame", over, 32), spans: [[c2, c3], [b2, b3]] },
        { el: canvas("pixel-frame", over, 16), spans: [[c3, PIXEL.boot], [b1, b2]] },
        { el: canvas("pixel-frame", over, SCREEN), spans: [[PIXEL.boot, b1]] },
      ];
      const sprite = (square) => {
        const wrap = element("pixel-sprite", over);
        wrap.style.left = `${square.x * 12.5}cqw`;
        wrap.style.top = `${square.y * 12.5}cqw`;
        return { wrap, art: canvas("", wrap, SCREEN / 8) };
      };
      const winner = sprite(k);
      const fallen = sprite(l);
      const star = (x, y) => {
        const el = drawRows(canvas("pixel-star", over, 7), PIXEL_STAR, 0, 0);
        el.style.left = sp(Math.round(x) - 3);
        el.style.top = sp(Math.round(y) - 3);
        return el;
      };
      const sq = SCREEN / 8;
      const twinkles = Array.from({ length: 6 }, (_, i) => {
        const a = (i / 6) * 2 * Math.PI + 0.4;
        const r = sq * (1.15 + 0.25 * (i % 2));
        return star((k.x + 0.5) * sq + r * Math.cos(a), (k.y + 0.5) * sq + r * Math.sin(a));
      });
      const burst = [[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([dx, dy]) => ({ dx, dy, el: star((l.x + 0.5) * sq, (l.y + 0.5) * sq) }));
      // The box where it hides neither king, as far from the winning one as it can be.
      const box = canvas("pixel-box", over, 112, 26);
      box.getContext("2d").drawImage(pixelBox("YOU WIN!", 112), 0, 0);
      const clear = (top) => [k, l].every(({ y }) => top + 26 <= y * sq || top >= (y + 1) * sq);
      const slots = [10, (SCREEN - 26) / 2, SCREEN - 10 - 26].sort((a, b) => Math.abs(b + 13 - (k.y + 0.5) * sq) - Math.abs(a + 13 - (k.y + 0.5) * sq));
      const top = slots.find(clear) ?? slots[0];
      box.style.top = sp(top);
      const offScreen = `0 ${top + 13 > SCREEN / 2 ? 40 : -40}cqw`;
      const fade = element("pixel-fade", over);

      // Drawn once, off the main show.
      let cancelled = false;
      (async () => {
        const n = 512;
        const others = { cgBoard, pieces: pieces.filter((el) => el !== loserEl), orientation, skip: kingEl };
        const [{ canvas: marked, king }, { canvas: bare, shade }, mated] = await Promise.all([
          paintBoard(n, others), paintBoard(n, { ...others, marks: false }), loadPicture(pieceUrl(loserEl)),
        ]);
        if (cancelled) return;
        const full = Object.assign(document.createElement("canvas"), { width: n, height: n });
        const ctx = full.getContext("2d");
        ctx.drawImage(marked, 0, 0);
        ctx.drawImage(king, (k.x * n) / 8, (k.y * n) / 8, n / 8, n / 8);
        ctx.drawImage(mated, (l.x * n) / 8, (l.y * n) / 8, n / 8, n / 8);
        frames.slice(0, 3).forEach(({ el }) => el.getContext("2d").drawImage(posterised(full, el.width), 0, 0));
        frames[3].el.getContext("2d").drawImage(gameBoyBoard(bare, shade, l), 0, 0);
        gameBoySprite(king, kingEl.classList.contains("black"), winner.art);
        gameBoySprite(mated, loserEl.classList.contains("black"), fallen.art);
      })().catch((err) => console.warn("8-bit:", err));

      // The king hops, turning about each time, in two-pixel steps.
      const hop = [{ translate: "0 0", scale: "1 1" }];
      PIXEL.hops.forEach((t, i) => {
        const was = i % 2 ? "-1 1" : "1 1", now = i % 2 ? "1 1" : "-1 1";
        hop.push(
          { translate: "0 0", scale: was, offset: at(t) },
          { translate: "0 0", scale: now, offset: at(t), easing: "steps(4, end)" },
          { translate: `0 ${sp(-8)}`, scale: now, offset: at(t + PIXEL.hopFor / 2), easing: "steps(4, start)" },
          { translate: "0 0", scale: now, offset: at(t + PIXEL.hopFor) },
        );
      });
      hop.push({ translate: "0 0", scale: PIXEL.hops.length % 2 ? "-1 1" : "1 1", offset: 1 });
      // The mated king blinks out.
      const blinks = [[0, PIXEL.blink]];
      for (let t = PIXEL.blink + 100; t < PIXEL.gone; t += 200) blinks.push([t, Math.min(t + 100, PIXEL.gone)]);
      return [
        ...frames.map(({ el, spans }) => show(el, spans)),
        show(winner.wrap, [[PIXEL.boot, b1]]),
        winner.art.animate(hop, { duration: ms, fill: "forwards" }),
        show(fallen.wrap, [[PIXEL.boot, PIXEL.gone]]),
        fallen.art.animate(shownDuring(blinks, ms), { duration: ms, fill: "forwards" }),
        ...twinkles.map((el, i) => {
          const start = PIXEL.box + 130 * i;
          return el.animate([
            { opacity: 0 }, { opacity: 0, offset: 0.5 }, { opacity: 1, offset: 0.5 }, { opacity: 1 },
          ], { duration: 400, delay: start, iterations: Math.floor((PIXEL.off - start) / 400) });
        }),
        ...burst.flatMap(({ dx, dy, el }) => [
          show(el, [[PIXEL.gone, PIXEL.gone + PIXEL.burstFor]]),
          el.animate([
            { translate: "0 0" }, { translate: "0 0", offset: at(PIXEL.gone), easing: "steps(4, end)" },
            { translate: `${sp(14 * dx)} ${sp(14 * dy)}`, offset: at(PIXEL.gone + PIXEL.burstFor) },
            { translate: `${sp(14 * dx)} ${sp(14 * dy)}` },
          ], { duration: ms, fill: "forwards" }),
        ]),
        show(box, [[PIXEL.box, PIXEL.off]]),
        box.animate([
          { translate: offScreen }, { translate: offScreen, offset: at(PIXEL.box), easing: "steps(6, end)" },
          { translate: "0 0", offset: at(PIXEL.box + 300) },
          { translate: "0 0", offset: at(PIXEL.boxOut), easing: "steps(6, end)" },
          { translate: offScreen, offset: at(PIXEL.boxOut + 300) }, { translate: offScreen },
        ], { duration: ms, fill: "forwards" }),
        // The screen powers on from blank and fades back to blank, in the palette's steps.
        fade.animate([
          { opacity: 0 }, { opacity: 0, offset: at(PIXEL.boot) },
          { opacity: 1, offset: at(PIXEL.boot), easing: "steps(3, end)" },
          { opacity: 0, offset: at(PIXEL.boot + PIXEL.bootFor) },
          { opacity: 0, offset: at(PIXEL.off), easing: "steps(3, start)" },
          { opacity: 1, offset: at(PIXEL.off + PIXEL.offFor) },
          { opacity: 1, offset: at(b1) }, { opacity: 0, offset: at(b1) }, { opacity: 0 },
        ], { duration: ms, fill: "forwards" }),
        {
          cancel() { cancelled = true; },
          pause() {}, currentTime: 0, endTime: 0,
        },
      ];
    },
  },
  bazooka: {
    name: "Bazooka",
    play({ over }, { centre, loser, pieces, winnerKing, loserKing, orientation, cgBoard, boardEl }) {
      const ms = BAZOOKA_MS;
      const B = BAZOOKA;
      const at = (t) => t / ms;
      const q = (v) => `${v * 12.5}cqw`;
      const random = seededRandom(1944);
      const winnerEl = pieces.find((el) => el.cgKey === winnerKing);
      const loserEl = pieces.find((el) => el.cgKey === loserKing);
      const l = squareCorner(loserKing, orientation);
      const K = { x: centre.x * 8, y: centre.y * 8 }, L = { x: loser.x * 8, y: loser.y * 8 };
      // On the king's shoulder: a little to his side of the line to the mated king.
      const toL = Math.atan2(L.y - K.y, L.x - K.x);
      const P = { x: K.x - 0.22 * Math.sin(toL), y: K.y + 0.22 * Math.cos(toL) - 0.08 };
      const aim = Math.atan2(L.y - P.y, L.x - P.x);
      const range = Math.hypot(L.x - P.x, L.y - P.y);
      const muzzle = (1 - BAZOOKA_TUBE.back) * BAZOOKA_TUBE.length;
      const rear = -BAZOOKA_TUBE.back * BAZOOKA_TUBE.length;
      const hit = B.fire + B.flight;
      const placed = (className, x, y) => {
        const el = element(className, over);
        el.style.left = q(x);
        el.style.top = q(y);
        return el;
      };

      // The mated king: scorched ground under him, and him whole, then holed.
      const scorch = placed("bazooka-scorch", L.x, L.y + 0.1);
      const hole = bazookaHole(random);
      const through = hole.through(l);
      // The scorch is a smudge round the hole, not over it: it has the board's mask, lined up with the board.
      scorch.style.maskImage = through;
      scorch.style.maskPosition = `${q(-L.x + 0.72)} ${q(-L.y - 0.1 + 0.56)}`;
      const king = (holed) => {
        const box = placed("bazooka-king", l.x, l.y);
        const piece = document.createElement("piece");
        piece.className = loserEl.className;
        box.append(piece);
        if (!holed) return box;
        piece.style.maskImage = piece.style.webkitMaskImage = hole.mask;
        const kingMask = getComputedStyle(loserEl).backgroundImage;
        const rims = ["char", "ember"].map((kind) => {
          const rim = element(`bazooka-rim ${kind}`, box);
          rim.style.backgroundImage = hole[kind];
          rim.style.maskImage = rim.style.webkitMaskImage = kingMask;
          return rim;
        });
        return { box, ember: rims[1] };
      };
      const whole = king(false);
      const holed = king(true);
      const smoke = Array.from({ length: B.puffs }, () =>
        placed("bazooka-smoke", l.x + BAZOOKA_HOLE.x / 100, l.y + BAZOOKA_HOLE.y / 100));

      // The bazooka, turned along the aim; the rocket and its trail in the same frame.
      const sight = placed("bazooka-aim", P.x, P.y);
      sight.style.rotate = `${aim}rad`;
      const tube = element("bazooka", sight);
      bazookaTube(tube, aim);
      const along = (className, x) => {
        const el = element(className, sight);
        el.style.left = q(x);
        return el;
      };
      const trail = Array.from({ length: 12 }, (_, i) => along("bazooka-puff", muzzle + ((range - muzzle) * (i + 0.5)) / 12));
      const rocket = along("bazooka-rocket", muzzle);
      rocket.style.backgroundImage = `url("data:image/svg+xml,${encodeURIComponent(ROCKET_SVG)}")`;
      element("bazooka-flame", rocket);
      const flash = along("bazooka-flash", muzzle + 0.15);
      const backBlast = Array.from({ length: 4 }, () => along("bazooka-puff blast", rear));
      const pop = placed("bazooka-pop", P.x, P.y);

      // The lock-on, the fireball and its shockwave, and the sparks.
      const reticle = placed("bazooka-reticle", L.x, L.y);
      const fire = [0, 1, 2].map(() => placed("bazooka-fire", L.x + (random() - 0.5) * 0.4, L.y + (random() - 0.5) * 0.4));
      const cloud = placed("bazooka-cloud", L.x, L.y);
      const ring = placed("bazooka-ring", L.x, L.y);
      const blast = { ...makeBlast(random, loser), at: hit };
      const sparks = new CanvasAnimation(over, hit + B.sparks, (ctx, size, now) => drawBlast(ctx, size, now, blast));
      sparks.canvas.classList.add("on-top");

      const pose = (t, { x = 0, z = 0, y = 0, r = 0, s = 1, easing = "linear" } = {}) => ({
        transform: `translateX(${q(x)}) rotateZ(${z}deg) rotateY(${y}deg) rotateX(${r}deg) scale(${s})`,
        offset: at(t), easing,
      });
      // Hidden by scale, not opacity: opacity would flatten the tube.
      const away = { y: -80, r: -300, s: 0.01 };
      const shake = (t, size, dur) => boardEl.animate([
        { translate: "0 0" }, { translate: `${-size}% ${size}%` }, { translate: `${size * 0.8}% ${-size * 0.7}%` },
        { translate: `${-size * 0.4}% ${size * 0.3}%` }, { translate: "0 0" },
      ], { duration: dur, delay: t, easing: "linear" });
      const recoil = { x: -Math.cos(aim) * 9, y: -Math.sin(aim) * 9 };
      return [
        // The real mated king stays hidden, and his square unlit: the hole lasts, showing the board.
        loserEl.animate([{ opacity: 0 }, { opacity: 0 }], { duration: Infinity }),
        // The shell went on through the board: the page shows through the hole.
        cgBoard.animate([
          { maskImage: through, maskSize: "100% 100%", maskRepeat: "no-repeat" },
          { maskImage: through, maskSize: "100% 100%", maskRepeat: "no-repeat" },
        ], { duration: Infinity, delay: hit }),
        ...[...cgBoard.querySelectorAll("square.check")].map((el) => el.animate(
          [{ opacity: 1 }, { opacity: 1, offset: at(hit) }, { opacity: 0, offset: at(hit) }, { opacity: 0 }],
          { duration: ms, fill: "forwards" })),
        whole.animate([
          { translate: "0 0" }, { translate: "0 0", offset: at(B.locked) },
          ...Array.from({ length: 10 }, (_, i) => ({ translate: `${i % 2 ? 3 : -3}% ${i % 3 ? 0 : -2}%`, offset: at(B.locked + ((hit - B.locked) * (i + 1)) / 11) })),
          { translate: "0 0", offset: at(hit) }, { translate: "0 0" },
        ], { duration: ms, fill: "forwards" }),
        whole.animate([{ opacity: 1 }, { opacity: 1, offset: at(hit) }, { opacity: 0, offset: at(hit) }, { opacity: 0 }], { duration: ms, fill: "forwards" }),
        holed.box.animate([{ opacity: 0 }, { opacity: 0, offset: at(hit) }, { opacity: 1, offset: at(hit) }, { opacity: 1 }], { duration: ms, fill: "forwards" }),
        holed.ember.animate([
          { opacity: 1 }, { opacity: 1, offset: 0.1 }, { opacity: 0.55, offset: 0.4 }, { opacity: 0.8, offset: 0.55 }, { opacity: 0.2 },
        ], { duration: 3000, delay: hit, fill: "forwards", easing: "ease-out" }),
        scorch.animate([{ opacity: 0 }, { opacity: 0, offset: at(hit) }, { opacity: 1, offset: at(hit + 300) }, { opacity: 1 }], { duration: ms, fill: "forwards" }),
        ...smoke.map((puff, i) => puff.animate([
          { translate: "-50% -50%", scale: 0.3, opacity: 0, easing: "ease-out" },
          { translate: "-50% -60%", scale: 0.6, opacity: 0.9, offset: 0.15 },
          { translate: `${i % 2 ? -40 : 30}% -110%`, scale: 1.1, opacity: 0.6, offset: 0.55 },
          { translate: `${i % 2 ? 10 : -30}% -160%`, scale: 1.6, opacity: 0 },
        ], { duration: B.puffFor, delay: B.smoke + (i * B.puffFor) / B.puffs, iterations: Infinity })),

        pop.animate([
          { scale: 0, opacity: 0 }, { scale: 0, opacity: 1, offset: at(B.draw) }, { scale: 1.2, opacity: 1, offset: at(B.draw + 120) },
          { scale: 0.2, opacity: 0, offset: at(B.draw + 300) }, { scale: 0, opacity: 0 },
        ], { duration: ms, fill: "forwards" }),
        tube.animate([
          pose(0, away), pose(B.draw, { ...away, easing: "cubic-bezier(.2, 1.3, .5, 1)" }),
          pose(B.drawn), pose(B.drawn + 250, { z: -2.5 }), pose(B.drawn + 500, { z: 2 }),
          pose(B.fire, { easing: "cubic-bezier(.1, .9, .3, 1)" }),
          pose(B.fire + 60, { x: -0.18, z: -4, easing: "ease-out" }), pose(B.fire + B.recoilFor),
          pose(B.stow, { easing: "cubic-bezier(.5, 0, .9, .5)" }), pose(B.stowed, { y: 80, r: 300, s: 0.01 }),
          pose(ms, { y: 80, r: 300, s: 0.01 }),
        ], { duration: ms, fill: "forwards" }),
        winnerEl.animate([
          { translate: "0 0" }, { translate: `${recoil.x}% ${recoil.y}%`, offset: 0.15, easing: "ease-out" }, { translate: "0 0" },
        ], { duration: B.recoilFor + 100, delay: B.fire }),
        winnerEl.animate([
          { translate: "0 0", easing: "ease-out" }, { translate: "0 -35%", offset: 0.22, easing: "ease-in" },
          { translate: "0 0", offset: 0.45, easing: "ease-out" }, { translate: "0 -35%", offset: 0.67, easing: "ease-in" },
          { translate: "0 0" },
        ], { duration: 1100, delay: B.cheer }),
        flash.animate([
          { scale: 0, opacity: 1 }, { scale: 1.3, opacity: 1, offset: 0.4 }, { scale: 0.6, opacity: 0 },
        ], { duration: 130, delay: B.fire }),
        ...backBlast.map((puff, i) => puff.animate([
          { translate: "-50% -50%", scale: 0.3, opacity: 0.9 },
          { translate: `${-140 - 60 * i}% ${-50 + (i - 1.5) * 50}%`, scale: 1.4 + 0.2 * i, opacity: 0 },
        ], { duration: 600, delay: B.fire, easing: "ease-out" })),
        rocket.animate([
          { translate: "0 -50%", opacity: 0 }, { translate: "0 -50%", opacity: 0, offset: at(B.fire) },
          { translate: "0 -50%", opacity: 1, offset: at(B.fire), easing: "cubic-bezier(.5, 0, 1, 1)" },
          { translate: `${q(range - muzzle - 0.3)} -50%`, opacity: 1, offset: at(hit) },
          { translate: `${q(range - muzzle - 0.3)} -50%`, opacity: 0, offset: at(hit) }, { translate: `${q(range - muzzle - 0.3)} -50%`, opacity: 0 },
        ], { duration: ms, fill: "forwards" }),
        ...trail.map((puff, i) => {
          // When the rocket (accelerating) passes it.
          const passes = B.fire + B.flight * Math.sqrt((i + 0.5) / 12);
          return puff.animate([
            { translate: "-50% -50%", scale: 0.4, opacity: 0.8 },
            { translate: `-50% ${-50 - 40 * random()}%`, scale: 1.6, opacity: 0 },
          ], { duration: 900, delay: passes, easing: "ease-out" });
        }),

        reticle.animate([
          { scale: 2.4, rotate: "90deg", opacity: 0 }, { scale: 2.4, rotate: "90deg", opacity: 0, offset: at(B.lock), easing: "cubic-bezier(.2, .9, .3, 1)" },
          { scale: 1, rotate: "0deg", opacity: 1, offset: at(B.locked) },
          { scale: 1, rotate: "0deg", opacity: 1, offset: at(B.locked + 100) }, { scale: 1, rotate: "0deg", opacity: 0, offset: at(B.locked + 100) },
          { scale: 1, rotate: "0deg", opacity: 0, offset: at(B.locked + 180) }, { scale: 1, rotate: "0deg", opacity: 1, offset: at(B.locked + 180) },
          { scale: 0.9, rotate: "0deg", opacity: 1, offset: at(hit) }, { scale: 0.9, rotate: "0deg", opacity: 0, offset: at(hit) },
          { scale: 0.9, rotate: "0deg", opacity: 0 },
        ], { duration: ms, fill: "forwards" }),
        ...fire.map((ball, i) => ball.animate([
          { scale: 0.1, opacity: 1, easing: "cubic-bezier(.1, .8, .3, 1)" },
          { scale: 1 - 0.15 * i, opacity: 1, offset: 0.35 }, { scale: 1.15 - 0.15 * i, opacity: 0 },
        ], { duration: B.boom - 80 * i, delay: hit + 40 * i })),
        cloud.animate([
          { translate: "-50% -50%", scale: 0.5, opacity: 0, easing: "ease-out" },
          { translate: "-50% -55%", scale: 1, opacity: 0.8, offset: 0.25 },
          { translate: "-50% -75%", scale: 1.7, opacity: 0 },
        ], { duration: 1400, delay: hit + 150 }),
        ring.animate([{ scale: 0.1, opacity: 1 }, { scale: 1, opacity: 0 }], { duration: B.ring, delay: hit, easing: "ease-out" }),
        sparks,
        shake(B.fire, 0.6, 160),
        shake(hit, 1.6, 360),
        ...impactFrames(over, [hit], ms, loser),
      ];
    },
  },
  woodcut: {
    name: "Woodcut",
    play({ over }, { pieces, winnerKing, loserKing, orientation, cgBoard, boardEl }) {
      const ms = WOODCUT_MS, W = WOODCUT;
      const at = (t) => t / ms;
      const kingEl = pieces.find((el) => el.cgKey === winnerKing);
      const k = squareCorner(winnerKing, orientation);
      const l = squareCorner(loserKing, orientation);
      const print = element("woodcut", over);
      element("woodcut-sheet", print);
      const redPlate = element("woodcut-red", print);
      const seal = element("woodcut-seal", print);
      seal.textContent = "勝";
      const corner = clearCorner(k, l);
      seal.style.left = `${(corner.x + 0.5) * 12.5}%`;
      seal.style.top = `${(corner.y + 0.5) * 12.5}%`;
      const blank = element("woodcut-cover", print);
      const roller = element("woodcut-roller", over);
      const block = element("woodcut-block", over);
      block.style.left = `${k.x * 12.5}%`;
      block.style.top = `${k.y * 12.5}%`;

      const art = drawnArt("Woodcut", print, { cgBoard, pieces, orientation }, ({ canvas, shade, king }, n) => {
        const sq = n / 8;
        const mask = Object.assign(document.createElement("canvas"), { width: n, height: n });
        [canvas, mask, ...(kingEl.classList.contains("black") ? [shade] : [])]
          .forEach((c) => c.getContext("2d").drawImage(king, k.x * sq, k.y * sq, sq, sq));
        const plates = woodcut(canvas, shade, mask);
        return { "--wc-black": plates.black, "--wc-red": plates.red };
      }, { skip: kingEl, marks: false });

      const pose = (y, r, s) => `perspective(250cqw) translateY(${y}cqw) rotateX(${r}deg) scale(${s})`;
      const rolled = W.roll + W.rollFor;
      const shake = (t) => boardEl.animate([
        { translate: "0 0" }, { translate: "0 .8%" }, { translate: "0 -.4%" }, { translate: "0 0" },
      ], { duration: 180, delay: t, easing: "linear" });
      return [
        print.animate([
          { opacity: 0, transform: pose(-2, 0, 1.04), easing: "ease-out" },
          { opacity: 1, transform: pose(0, 0, 1), offset: at(W.layFor) },
          { opacity: 1, transform: pose(0, 0, 1), offset: at(W.peel), easing: "cubic-bezier(.5, 0, .8, .4)" },
          { opacity: 1, transform: pose(-12, 55, 1), offset: at(W.peel + 0.7 * W.peelFor) },
          { opacity: 0, transform: pose(-25, 80, 1), offset: at(W.peel + W.peelFor) },
          { opacity: 0, transform: pose(-25, 80, 1) },
        ], { duration: ms, fill: "forwards" }),
        blank.animate([
          { scale: "1 1" }, { scale: "1 1", offset: at(W.roll) }, { scale: "1 0", offset: at(rolled) }, { scale: "1 0" },
        ], { duration: ms, fill: "forwards" }),
        roller.animate([
          { translate: "0 -50%", opacity: 0 }, { translate: "0 -50%", opacity: 0, offset: at(W.roll - 150) },
          { translate: "0 -50%", opacity: 1, offset: at(W.roll) },
          { translate: "0 calc(100cqw - 50%)", opacity: 1, offset: at(rolled) },
          { translate: "0 calc(100cqw + 20%)", opacity: 0, offset: at(rolled + 200) },
          { translate: "0 calc(100cqw + 20%)", opacity: 0 },
        ], { duration: ms, fill: "forwards" }),
        block.animate([
          { scale: 1.7, opacity: 0 }, { scale: 1.7, opacity: 0, offset: at(W.king - 300), easing: "ease-out" },
          { scale: 1.5, opacity: 1, offset: at(W.king - 150), easing: "ease-in" },
          { scale: 1, opacity: 1, offset: at(W.king) }, { scale: 1, opacity: 1, offset: at(W.king + 120), easing: "ease-out" },
          { scale: 1.6, opacity: 0, offset: at(W.king + 400) }, { scale: 1.6, opacity: 0 },
        ], { duration: ms, fill: "forwards" }),
        redPlate.animate([
          { opacity: 0 }, { opacity: 0, offset: at(W.king) }, { opacity: 1, offset: at(W.king) }, { opacity: 1 },
        ], { duration: ms, fill: "forwards" }),
        seal.animate([
          { scale: 2.2, opacity: 0 }, { scale: 2.2, opacity: 0, offset: at(W.seal - 160), easing: "ease-in" },
          { scale: 1, opacity: 0.92, offset: at(W.seal) }, { scale: 1, opacity: 0.92 },
        ], { duration: ms, fill: "forwards" }),
        shake(W.king),
        shake(W.seal),
        kingEl.animate([
          { translate: "0 0", easing: "ease-out" }, { translate: "0 -30%", offset: 0.25, easing: "ease-in" },
          { translate: "0 0", offset: 0.5, easing: "ease-out" }, { translate: "0 -30%", offset: 0.75, easing: "ease-in" },
          { translate: "0 0" },
        ], { duration: 900, delay: W.peel + W.peelFor }),
        art,
      ];
    },
  },
  blueprint: {
    name: "Blueprint",
    play({ over }, { pieces, winnerKing, loserKing, orientation, cgBoard }) {
      const ms = BLUEPRINT_MS, B = BLUEPRINT;
      const at = (t) => t / ms;
      const kingEl = pieces.find((el) => el.cgKey === winnerKing);
      const k = squareCorner(winnerKing, orientation);
      const l = squareCorner(loserKing, orientation);
      const win = element("blueprint-window", over);
      const sheet = element("blueprint-sheet", win);
      const scan = element("blueprint-scan", over);
      const art = drawnArt("Blueprint", sheet, { cgBoard, pieces, orientation },
        ({ canvas, shade }) => ({ "--bp": blueprint(canvas, shade) }), { marks: false });

      // The drafting, in squares.
      const f = (v) => v.toFixed(3);
      const K = { x: k.x + 0.5, y: k.y + 0.5 }, L = { x: l.x + 0.5, y: l.y + 0.5 };
      const r = 0.62;
      const ring = `M${f(K.x + r)} ${f(K.y)} A${r} ${r} 0 1 1 ${f(K.x - r)} ${f(K.y)} A${r} ${r} 0 1 1 ${f(K.x + r)} ${f(K.y)}`;
      const ticks = [[1, 0], [-1, 0], [0, 1], [0, -1]].map(([dx, dy]) =>
        `M${f(K.x + dx * (r - 0.12))} ${f(K.y + dy * (r - 0.12))} L${f(K.x + dx * (r + 0.32))} ${f(K.y + dy * (r + 0.32))}`).join(" ");
      // The dimension line runs beside the line between the kings, on the side towards the middle.
      const span = Math.hypot(L.x - K.x, L.y - K.y);
      const u = { x: (L.x - K.x) / span, y: (L.y - K.y) / span };
      const mid = { x: (K.x + L.x) / 2, y: (K.y + L.y) / 2 };
      let p = { x: -u.y, y: u.x };
      if (p.x * (4 - mid.x) + p.y * (4 - mid.y) < 0) p = { x: -p.x, y: -p.y };
      const off = (pt, d, along = 0) => `${f(pt.x + p.x * d + u.x * along)} ${f(pt.y + p.y * d + u.y * along)}`;
      const d = 0.85;
      const dim = `M${off(K, 0.45)} L${off(K, d + 0.15)} M${off(L, 0.45)} L${off(L, d + 0.15)} M${off(K, d)} L${off(L, d)}`;
      const arrow = (pt, dir) => `M${off(pt, d)} L${off(pt, d + 0.07, dir * 0.22)} L${off(pt, d - 0.07, dir * 0.22)} Z`;
      let angle = (Math.atan2(u.y, u.x) * 180) / Math.PI;
      if (angle > 90) angle -= 180;
      if (angle < -90) angle += 180;
      const label = { x: mid.x + p.x * (d + 0.2), y: mid.y + p.y * (d + 0.2) };
      // The title block, in the corner clear of both kings.
      const c = clearCorner(k, l);
      const tw = 2.9, th = 1.25;
      const x0 = c.x ? 8 - 0.18 - tw : 0.18, y0 = c.y ? 8 - 0.18 - th : 0.18;
      const title = `M${f(x0)} ${f(y0)} H${f(x0 + tw)} V${f(y0 + th)} H${f(x0)} Z M${f(x0)} ${f(y0 + 0.62)} H${f(x0 + tw)} M${f(x0 + 1.55)} ${f(y0 + 0.62)} V${f(y0 + th)}`;
      const side = kingEl.classList.contains("black") ? "BLACK" : "WHITE";
      const marks = document.createElementNS("http://www.w3.org/2000/svg", "svg");
      marks.setAttribute("viewBox", "0 0 8 8");
      marks.classList.add("blueprint-marks");
      marks.innerHTML = `
        <rect class="block" x="${f(x0)}" y="${f(y0)}" width="${tw}" height="${th}"/>
        <path class="draw" pathLength="1" d="${ring}"/>
        <path class="draw" pathLength="1" d="${ticks}"/>
        <path class="draw" pathLength="1" d="${dim}"/>
        <path class="draw" pathLength="1" d="${title}"/>
        <g class="arrows"><path d="${arrow(K, 1)}"/><path d="${arrow(L, -1)}"/>
          <text x="${f(label.x)}" y="${f(label.y)}" transform="rotate(${f(angle)} ${f(label.x)} ${f(label.y)})" text-anchor="middle" dominant-baseline="middle">CHECKMATE</text></g>
        <text class="big" x="${f(x0 + tw / 2)}" y="${f(y0 + 0.33)}" text-anchor="middle" dominant-baseline="middle">CHECKMATE</text>
        <text x="${f(x0 + 0.78)}" y="${f(y0 + 0.94)}" text-anchor="middle" dominant-baseline="middle">${side} WINS</text>
        <text x="${f(x0 + 2.22)}" y="${f(y0 + 0.94)}" text-anchor="middle" dominant-baseline="middle">SCALE 1:1</text>`;
      sheet.append(marks);
      const [ringPath, tickPath, dimPath, titlePath] = marks.querySelectorAll("path.draw");
      const [bigText, sideText, scaleText] = marks.querySelectorAll(":scope > text");
      const draw = (path, from, dur) => path.animate([
        { strokeDashoffset: 1 }, { strokeDashoffset: 1, offset: at(from), easing: "ease-in-out" },
        { strokeDashoffset: 0, offset: at(from + dur) }, { strokeDashoffset: 0 },
      ], { duration: ms, fill: "forwards" });
      const appear = (el, from, dur = 200) => el.animate([
        { opacity: 0 }, { opacity: 0, offset: at(from) }, { opacity: 1, offset: at(from + dur) }, { opacity: 1 },
      ], { duration: ms, fill: "forwards" });

      // The sweeps: the window slides one way, the sheet the other, the scan line on the window's edge.
      const sweep = "cubic-bezier(.45, 0, .55, 1)";
      const slide = (sign) => [
        { translate: `${sign * -100}cqw 0` }, { translate: `${sign * -100}cqw 0`, offset: at(B.scan), easing: sweep },
        { translate: "0 0", offset: at(B.scan + B.scanFor) }, { translate: "0 0", offset: at(B.wipe), easing: sweep },
        { translate: `${sign * -100}cqw 0`, offset: at(B.wipe + B.wipeFor) }, { translate: `${sign * -100}cqw 0` },
      ];
      return [
        win.animate(slide(1), { duration: ms, fill: "forwards" }),
        sheet.animate(slide(-1), { duration: ms, fill: "forwards" }),
        scan.animate([
          { transform: "translateX(0)", opacity: 0 }, { transform: "translateX(0)", opacity: 1, offset: at(B.scan), easing: sweep },
          { transform: "translateX(100cqw)", opacity: 1, offset: at(B.scan + B.scanFor) },
          { transform: "translateX(100cqw)", opacity: 0, offset: at(B.scan + B.scanFor + 150) },
          { transform: "translateX(100cqw)", opacity: 0, offset: at(B.wipe - 150) },
          { transform: "translateX(100cqw)", opacity: 1, offset: at(B.wipe), easing: sweep },
          { transform: "translateX(0)", opacity: 1, offset: at(B.wipe + B.wipeFor) },
          { transform: "translateX(0)", opacity: 0, offset: at(B.wipe + B.wipeFor + 150) }, { transform: "translateX(0)", opacity: 0 },
        ], { duration: ms, fill: "forwards" }),
        draw(ringPath, B.ring, B.ringFor),
        draw(tickPath, B.ring + B.ringFor - 100, 250),
        draw(dimPath, B.dim, B.dimFor),
        appear(marks.querySelector(".arrows"), B.dim + B.dimFor - 100),
        appear(marks.querySelector(".block"), B.title),
        draw(titlePath, B.title, B.titleFor),
        appear(bigText, B.title + B.titleFor),
        appear(sideText, B.title + B.titleFor + B.text),
        appear(scaleText, B.title + B.titleFor + 2 * B.text),
        kingEl.animate([
          { translate: "0 0", easing: "ease-out" }, { translate: "0 -30%", offset: 0.25, easing: "ease-in" },
          { translate: "0 0", offset: 0.5, easing: "ease-out" }, { translate: "0 -30%", offset: 0.75, easing: "ease-in" },
          { translate: "0 0" },
        ], { duration: 900, delay: B.wipe + B.wipeFor }),
        art,
      ];
    },
  },
  stained: {
    name: "Stained glass",
    play({ over }, { centre, pieces, winnerKing, orientation, cgBoard }) {
      const ms = STAINED_MS, S = STAINED;
      const at = (t) => t / ms;
      const kingEl = pieces.find((el) => el.cgKey === winnerKing);
      const k = squareCorner(winnerKing, orientation);
      const win = element("stained", over);
      const art = drawnArt("Stained glass", win, { cgBoard, pieces, orientation }, ({ canvas, shade, king }, n) => {
        const sq = n / 8;
        const mask = Object.assign(document.createElement("canvas"), { width: n, height: n });
        [canvas, mask].forEach((c) => c.getContext("2d").drawImage(king, k.x * sq, k.y * sq, sq, sq));
        return { "--glass": stainedGlass(canvas, shade, mask) };
      }, { skip: kingEl, marks: false });

      const far = Math.max(...[0, 7].flatMap((x) => [0, 7].map((y) => Math.hypot(x - k.x, y - k.y))));
      const tiles = Array.from({ length: 64 }, (_, i) => {
        const col = i % 8, row = Math.floor(i / 8);
        const tile = element("stained-tile", win);
        tile.style.left = `${col * 12.5}%`;
        tile.style.top = `${row * 12.5}%`;
        tile.style.backgroundPosition = `${-col * 12.5}cqw ${-row * 12.5}cqw`;
        const dist = Math.hypot(col - k.x, row - k.y);
        const flip = S.flip + S.wave * dist;
        const out = S.out + S.outWave * (far - dist);
        const turn = (deg) => `perspective(60cqw) rotateY(${deg}deg)`;
        return tile.animate([
          { transform: turn(-90) }, { transform: turn(-90), offset: at(flip), easing: "cubic-bezier(.3, 1.4, .6, 1)" },
          { transform: turn(0), offset: at(flip + S.flipFor) }, { transform: turn(0), offset: at(out), easing: "ease-in" },
          { transform: turn(90), offset: at(out + S.flipFor * 0.7) }, { transform: turn(90) },
        ], { duration: ms, fill: "forwards" });
      });
      const light = element("stained-light", win);
      const rays = element("stained-rays", win);
      const glow = element("stained-glow", win);
      glow.style.left = `${centre.x * 100}%`;
      glow.style.top = `${centre.y * 100}%`;
      const lit = (peak) => [
        { opacity: 0 }, { opacity: 0, offset: at(S.light), easing: "ease-out" }, { opacity: peak, offset: at(S.light + S.lightFor) },
        { opacity: peak, offset: at(S.dark), easing: "ease-in" }, { opacity: 0, offset: at(S.dark + S.darkFor) }, { opacity: 0 },
      ];
      return [
        ...tiles,
        light.animate(lit(1), { duration: ms, fill: "forwards" }),
        rays.animate(lit(1), { duration: ms, fill: "forwards" }),
        rays.animate([{ rotate: "-3deg" }, { rotate: "4deg" }], { duration: ms, fill: "forwards" }),
        glow.animate([
          { scale: 0.6, opacity: 0 }, { scale: 0.6, opacity: 0, offset: at(S.light + 200), easing: "ease-out" },
          { scale: 1.1, opacity: 1, offset: at(S.light + 700), easing: "ease-in-out" }, { scale: 0.9, opacity: 0.75, offset: at(2900), easing: "ease-in-out" },
          { scale: 1.1, opacity: 1, offset: at(3600), easing: "ease-in" }, { scale: 0.8, opacity: 0, offset: at(S.dark + S.darkFor) },
          { scale: 0.8, opacity: 0 },
        ], { duration: ms, fill: "forwards" }),
        kingEl.animate([
          { translate: "0 0", easing: "ease-out" }, { translate: "0 -30%", offset: 0.25, easing: "ease-in" },
          { translate: "0 0", offset: 0.5, easing: "ease-out" }, { translate: "0 -30%", offset: 0.75, easing: "ease-in" },
          { translate: "0 0" },
        ], { duration: 900, delay: S.out + S.outWave * far + S.flipFor * 0.7 }),
        art,
      ];
    },
  },
  halftone: {
    name: "Halftone print",
    play({ over }, { pieces, winnerKing, loserKing, orientation, cgBoard, boardEl }) {
      const ms = HALFTONE_MS, H = HALFTONE;
      const at = (t) => t / ms;
      const kingEl = pieces.find((el) => el.cgKey === winnerKing);
      const k = squareCorner(winnerKing, orientation);
      const l = squareCorner(loserKing, orientation);
      const sheet = element("halftone", over);
      const plates = HALFTONE_INKS.map(({ name }) => {
        const plate = element("halftone-plate", sheet);
        plate.style.backgroundImage = `var(--ht-${name})`;
        return plate;
      });
      const art = drawnArt("Halftone print", sheet, { cgBoard, pieces, orientation }, ({ canvas, shade }) =>
        Object.fromEntries(halftonePlates(canvas, shade).map((plate, i) => [`--ht-${HALFTONE_INKS[i].name}`, plate])), { marks: false });

      // The speech bubble, in squares: off the king's diagonal, covering neither king, as far from the mated one as it can.
      const K = { x: k.x + 0.5, y: k.y + 0.5 }, L = { x: l.x + 0.5, y: l.y + 0.5 };
      const rx = 1.65, ry = 0.8;
      const covers = (b, s) => Math.abs(b.x - s.x) < rx + 0.35 && Math.abs(b.y - s.y) < ry + 0.45;
      const B = [[1, 1], [1, -1], [-1, 1], [-1, -1], [0, 1], [0, -1]]
        .map(([dx, dy]) => ({ x: Math.min(6.2, Math.max(1.8, K.x + 2.1 * dx)), y: Math.min(7.05, Math.max(0.95, K.y + 1.9 * dy)) }))
        .map((b) => ({ ...b, score: covers(b, K) || covers(b, L) ? -1 : Math.hypot(b.x - L.x, b.y - L.y) }))
        .reduce((best, b) => (b.score > best.score ? b : best));
      const span = Math.hypot(K.x - B.x, K.y - B.y);
      const w = { x: (K.x - B.x) / span, y: (K.y - B.y) / span };
      const f = (v) => v.toFixed(3);
      const tip = `${f(K.x - w.x * 0.45)} ${f(K.y - w.y * 0.45)}`;
      const tail = `M${f(B.x - w.y * 0.38)} ${f(B.y + w.x * 0.38)} L${tip} L${f(B.x + w.y * 0.38)} ${f(B.y - w.x * 0.38)} Z`;
      const bubble = document.createElementNS("http://www.w3.org/2000/svg", "svg");
      bubble.setAttribute("viewBox", "0 0 8 8");
      bubble.classList.add("halftone-bubble");
      bubble.style.transformOrigin = `${B.x * 12.5}% ${B.y * 12.5}%`;
      bubble.innerHTML = `<g transform="rotate(-4 ${f(B.x)} ${f(B.y)})">
        <path class="line" d="${tail}"/><ellipse class="line" cx="${f(B.x)}" cy="${f(B.y)}" rx="${rx}" ry="${ry}"/>
        <path d="${tail}"/><text x="${f(B.x)}" y="${f(B.y + 0.02)}" text-anchor="middle" dominant-baseline="middle">CHECKMATE!</text></g>`;
      over.append(bubble);

      const end = H.split + H.splitFor;
      const shake = (t, size) => boardEl.animate([
        { translate: "0 0" }, { translate: `${-size}% ${size}%` }, { translate: `${size * 0.6}% ${-size * 0.5}%` }, { translate: "0 0" },
      ], { duration: 200, delay: t, easing: "linear" });
      return [
        sheet.animate([
          { opacity: 0 }, { opacity: 1, offset: at(H.paperFor) }, { opacity: 1, offset: at(H.split + 200), easing: "ease-in" },
          { opacity: 0, offset: at(end) }, { opacity: 0 },
        ], { duration: ms, fill: "forwards" }),
        ...plates.map((plate, i) => {
          const [ox, oy] = HALFTONE_INKS[i].off;
          const off = (s) => `${ox * s}cqw ${oy * s}cqw`;
          return plate.animate([
            { opacity: 0, translate: off(1) }, { opacity: 0, translate: off(1), offset: at(H.plates[i]) },
            { opacity: 1, translate: off(1), offset: at(H.plates[i] + H.slam) },
            { opacity: 1, translate: off(1), offset: at(H.register), easing: "cubic-bezier(.2, 1.6, .5, 1)" },
            { opacity: 1, translate: "0 0", offset: at(H.register + H.registerFor) },
            { opacity: 1, translate: "0 0", offset: at(H.split), easing: "ease-in" },
            { opacity: 0, translate: off(5), offset: at(end) }, { opacity: 0, translate: off(5) },
          ], { duration: ms, fill: "forwards" });
        }),
        ...H.plates.map((t) => shake(t, 0.35)),
        shake(H.register, 0.9),
        bubble.animate([
          { scale: 0, opacity: 1 }, { scale: 0, opacity: 1, offset: at(H.bubble), easing: "cubic-bezier(.2, 1.5, .5, 1)" },
          { scale: 1, opacity: 1, offset: at(H.bubble + H.bubbleFor) }, { scale: 1, opacity: 1, offset: at(H.pop), easing: "ease-in" },
          { scale: 1.25, opacity: 0, offset: at(H.pop + 150) }, { scale: 1.25, opacity: 0 },
        ], { duration: ms, fill: "forwards" }),
        kingEl.animate([
          { translate: "0 0", easing: "ease-out" }, { translate: "0 -30%", offset: 0.25, easing: "ease-in" },
          { translate: "0 0", offset: 0.5, easing: "ease-out" }, { translate: "0 -30%", offset: 0.75, easing: "ease-in" },
          { translate: "0 0" },
        ], { duration: 900, delay: end }),
        art,
      ];
    },
  },
  stamp: {
    name: "Rubber stamp",
    play({ over }, { pieces, winnerKing, boardEl }) {
      const ms = STAMP_MS, S = STAMP;
      const at = (t) => t / ms;
      over.classList.add("unclipped");
      const kingEl = pieces.find((el) => el.cgKey === winnerKing);
      const ink = element("stamp-ink", over);
      ink.style.backgroundImage = `url("data:image/svg+xml,${encodeURIComponent(STAMP_INK_SVG)}")`;
      const shadow = element("stamp-shadow", over);
      const fade = element("stamp-fade", over);
      const stamp = element("stamp", element("stamp-camera", fade));
      buildStamp(stamp);

      // Where the stamp is, and its shadow (cast down and to the right, softer and fainter higher up).
      const keys = [
        [0, { swing: 80, lift: 30, dx: 18, dy: -60, spin: -30 }, "cubic-bezier(.3, .5, .7, 1)"],
        [140, { swing: 40, lift: 6 }, "cubic-bezier(.6, 0, 1, .7)"],
        [S.hit, {}, "ease-out"],
        [S.squash, { sz: 0.88 }, "ease-out"],
        [S.lift, {}, "cubic-bezier(.4, 0, .8, .6)"],
        [S.gone, { swing: 80, lift: 45, dx: -12, dy: -80, spin: 8 }, "linear"],
        [ms, { swing: 80, lift: 45, dx: -12, dy: -80, spin: 8 }, "linear"],
      ];
      const height = (p) => (p.lift ?? 0) + 0.5 * (p.swing ?? 0);
      const shake = (t, size) => boardEl.animate([
        { translate: "0 0" }, { translate: `0 ${size}%` }, { translate: `${-size * 0.4}% ${-size * 0.5}%` },
        { translate: `${size * 0.2}% ${size * 0.2}%` }, { translate: "0 0" },
      ], { duration: 220, delay: t, easing: "linear" });
      return [
        stamp.animate(keys.map(([t, p, easing]) => ({ transform: stampPose(p), offset: at(t), easing })),
          { duration: ms, fill: "forwards" }),
        fade.animate([
          { opacity: 0 }, { opacity: 1, offset: at(100) }, { opacity: 1, offset: at(S.gone - 200) },
          { opacity: 0, offset: at(S.gone) }, { opacity: 0 },
        ], { duration: ms, fill: "forwards" }),
        shadow.animate(keys.map(([t, p, easing]) => {
          const h = height(p);
          return {
            transform: `translate(${(p.dx ?? 0) + 0.25 * h}cqw, ${(p.dy ?? 0) + 0.15 * h}cqw) rotate(${p.spin ?? STAMP_ANGLE}deg) scale(${1 + h / 120})`,
            opacity: t === 0 || t >= S.gone ? 0 : 0.55 * Math.max(0, 1 - h / 70), offset: at(t), easing,
          };
        }), { duration: ms, fill: "forwards" }),
        // Wet and dark as the stamp lifts, drying lighter; gone before the end.
        ink.animate([
          { opacity: 0 }, { opacity: 0, offset: at(S.hit) }, { opacity: 0.85, offset: at(S.hit) },
          { opacity: 0.85, offset: at(S.lift), easing: "ease-out" }, { opacity: 0.62, offset: at(S.lift + 900) },
          { opacity: 0.62, offset: at(S.fade), easing: "ease-in" }, { opacity: 0 },
        ], { duration: ms, fill: "forwards" }),
        shake(S.hit, 1.2),
        kingEl.animate([
          { translate: "0 0", easing: "ease-out" }, { translate: "0 -30%", offset: 0.25, easing: "ease-in" },
          { translate: "0 0", offset: 0.5, easing: "ease-out" }, { translate: "0 -30%", offset: 0.75, easing: "ease-in" },
          { translate: "0 0" },
        ], { duration: 900, delay: S.cheer }),
      ];
    },
  },
  boing: {
    name: "Boing ball",
    play({ over }, { centre, loser, pieces, winnerKing, loserKing, orientation, boardEl }) {
      over.classList.add("unclipped");
      const K = { x: centre.x * 8, y: centre.y * 8 }, L = { x: loser.x * 8, y: loser.y * 8 };
      const left = K.x + L.x < 8;
      const S = { x: left ? -2.5 : 10.5, y: 1 }, E = { x: left ? 11 : -3, y: -1 };
      const { segments, landings, end } = boingFlight(K, L, S, E, 5);
      const hit = landings[landings.length - 1];
      const pop = hit + BOING_KING_POP;
      const ms = Math.max(end, pop + 0.5) * 1000 + 200;
      const loserEl = pieces.find((el) => el.cgKey === loserKing);
      const winnerEl = pieces.find((el) => el.cgKey === winnerKing);
      const l = squareCorner(loserKing, orientation);
      const king = element("boing-king", over);
      king.style.left = `${l.x * 12.5}cqw`;
      king.style.top = `${l.y * 12.5}cqw`;
      const piece = document.createElement("piece");
      piece.className = loserEl.className;
      king.append(piece);

      const draw = (ctx, size, now) => {
        const seg = segments.find((s) => now < s.t0 + s.dur);
        if (!seg) return;
        const s = size / 8;
        const u = (now - seg.t0) / seg.dur;
        const x = seg.from.x + (seg.to.x - seg.from.x) * u;
        const y = seg.from.y + (seg.to.y - seg.from.y) * u;
        const h = Math.max(0, seg.h(u));
        const R = BOING_R * s;
        // Squashed for a moment at each bounce, about its bottom.
        const near = Math.min(...landings.map((t) => Math.abs(now - t)));
        const squash = 0.2 * Math.max(0, 1 - near / 0.06);
        ctx.globalAlpha = Math.min(1, now / 0.12);
        ctx.fillStyle = `rgb(40 10 60 / ${0.38 * Math.max(0, 1 - h / 8)})`;
        ctx.beginPath();
        ctx.ellipse((x + 0.35) * s, (y + 0.3) * s, R * (1 + h / 14), 0.45 * R * (1 + h / 14), 0, 0, 2 * Math.PI);
        ctx.fill();
        const cx = x * s, cy = (y - h - 0.2) * s;
        ctx.save();
        ctx.translate(cx, cy + R);
        ctx.scale(1 + squash, 1 - squash);
        drawBoing(ctx, 0, -R, R, (left ? 1 : -1) * BOING_SPIN * now);
        ctx.restore();
      };
      const shake = (t) => boardEl.animate([
        { translate: "0 0" }, { translate: "0 1.2%" }, { translate: "-.5% -.6%" }, { translate: ".3% .3%" }, { translate: "0 0" },
      ], { duration: 240, delay: t, easing: "linear" });
      const at = (t) => (t * 1000) / ms;
      const ball = new CanvasAnimation(over, ms, draw, 0.4);
      ball.canvas.classList.add("boing");
      return [
        loserEl.animate([{ opacity: 0 }, { opacity: 0 }], { duration: ms }),
        king.animate([
          { scale: "1 1" }, { scale: "1 1", offset: at(hit - 0.07), easing: "ease-in" },
          { scale: "1.35 .22", offset: at(hit) }, { scale: "1.35 .22", offset: at(pop), easing: "cubic-bezier(.2, 1.6, .5, 1)" },
          { scale: "1 1", offset: at(pop + 0.45) }, { scale: "1 1" },
        ], { duration: ms, fill: "forwards" }),
        ball,
        shake(hit * 1000),
        winnerEl.animate([
          { translate: "0 0", easing: "ease-out" }, { translate: "0 -30%", offset: 0.25, easing: "ease-in" },
          { translate: "0 0", offset: 0.5, easing: "ease-out" }, { translate: "0 -30%", offset: 0.75, easing: "ease-in" },
          { translate: "0 0" },
        ], { duration: 900, delay: (hit + 0.3) * 1000 }),
      ];
    },
  },
  copper: {
    name: "Copper bars",
    play({ under, over }, { pieces, winnerKing }) {
      const winnerEl = pieces.find((el) => el.cgKey === winnerKing);
      const side = winnerEl.classList.contains("white") ? "WHITE" : "BLACK";
      const text = `*** CHECKMATE *** ${side} WINS ***`;
      const scrollEnd = (0.5 + text.length * SCROLL_ADVANCE + 1) / SCROLL_SPEED;
      const ms = scrollEnd * 1000 + 400;
      const end = ms / 1000;
      const fade = (now) => Math.min(1, now / 0.3, (end - now) / 0.4);
      const bars = new CanvasAnimation(under, ms, (ctx, size, now) => drawCopper(ctx, size / 8, now, 0.92 * fade(now)));
      const scroller = new CanvasAnimation(over, ms, (ctx, size, now) => drawScroller(ctx, size / 8, now, text));
      bars.canvas.classList.add("on-top");
      scroller.canvas.classList.add("on-top");
      const hop = (delay) => winnerEl.animate([
        { translate: "0 0", easing: "ease-out" }, { translate: "0 -30%", offset: 0.5, easing: "ease-in" },
        { translate: "0 0" },
      ], { duration: 450, delay });
      return [bars, scroller, hop(ms - 1400), hop(ms - 950)];
    },
  },
  slabs: {
    name: "Thick pieces",
    play({ over }, { centre, pieces, winnerKing, loserKing, orientation, cgBoard, coords, boardEl }) {
      const ms = SLAB_MS;
      const zoom = standZoom(centre, SLAB_LOOK);
      const camera = (t) => standCamera(t, zoom, SLAB, SLAB_LOOK);
      const kingEl = pieces.find((el) => el.cgKey === winnerKing);
      const winner = kingEl.classList.contains("white") ? "white" : "black";
      const { stage, lines, flash } = standStage(over, centre);
      const floor = floorCopy(cgBoard, coords, orientation);
      stage.append(floor);
      const random = seededRandom(1947);
      const kingAt = squareCorner(winnerKing, orientation);
      const far = Math.max(...[0, 7].flatMap((x) => [0, 7].map((y) => Math.hypot(x - kingAt.x, y - kingAt.y))));

      const slabs = pieces.flatMap((source) => {
        const corner = squareCorner(source.cgKey, orientation);
        const fromKing = Math.hypot(corner.x - kingAt.x, corner.y - kingAt.y);
        const king = source === kingEl;
        const ours = source.classList.contains(winner);
        // Out from the king and back in to him.
        const p = {
          up: SLAB.pop + SLAB.popStep * fromKing,
          down: SLAB.land + SLAB.landStep * (far - fromKing),
          height: king ? SLAB_KING : 1 + 0.4 * random(),
          grow: king ? 0.8 : 0.35,
          turns: king ? 2 : ours ? 1 : -1,
          mated: source.cgKey === loserKing,
        };
        const slab = element("slab", stage);
        slab.style.left = `${corner.x * 12.5}%`;
        slab.style.top = `${corner.y * 12.5}%`;
        const count = king ? SLAB_KING_LAYERS : SLAB_LAYERS;
        const layers = Array.from({ length: count }, (_, i) => {
          const layer = document.createElement("piece");
          layer.className = source.className;
          const inner = i > 0 && i < count - 1;
          if (inner) layer.classList.add("slab-edge");
          layer.style.transform = `translateZ(${(i / (count - 1) - 0.5) * SLAB_DEPTH * 12.5}cqw)`;
          slab.append(layer);
          return inner ? null : layer;
        }).filter(Boolean);
        const shadow = element("standee-shadow slab-shadow", floor);
        shadow.style.left = `${(corner.x + 0.5) * 12.5}%`;
        shadow.style.top = `${(corner.y + 0.5) * 12.5}%`;
        const faces = king ? layers.map((face) => kingGlow(face, ms, [SLAB.tilted, SLAB.land, SLAB.flat]))
          : ours ? [] : layers.map((face) => loserDim(face, ms, [p.up, p.up + SLAB.popFor, SLAB.flipBack, SLAB.flat]));
        return [
          slab.animate(sampleFrames(ms, (t) => ({ transform: slabPose(t, p, camera(t)).transform })), { duration: ms }),
          shadow.animate(sampleFrames(ms, (t) => {
            const { h } = slabPose(t, p, camera(t));
            return { opacity: Math.min(1, h * 2) / (1 + 0.3 * h), scale: `${1 + 0.4 * h}` };
          }), { duration: ms }),
          ...faces,
        ];
      });

      return [
        stage.animate(sampleFrames(ms, (t) => stageFrame(camera(t), centre)), { duration: ms }),
        ...slabs,
        ...standFinish({ ms, flat: SLAB.flat, lines, flash, over, boardEl }),
      ];
    },
  },
  panels: {
    name: "Flip panels",
    play({ over }, { pieces, winnerKing, orientation, cgBoard, coords, boardEl }) {
      const ms = PANEL_MS;
      const middle = { x: 0.5, y: 0.5 };
      const camera = (t) => standCamera(t, PANEL_LOOK.zoom, PANEL, PANEL_LOOK);
      const kingEl = pieces.find((el) => el.cgKey === winnerKing);
      const winner = kingEl.classList.contains("white") ? "white" : "black";
      const { stage, lines, flash } = standStage(over, middle);
      const floor = floorCopy(cgBoard, coords, orientation);
      // The picture on the panels' backs, board-sized: the winning king on a gold sunburst.
      const art = document.createElement("div");
      art.className = "panel-art";
      const big = document.createElement("piece");
      big.className = `king ${winner}`;
      art.append(big);
      const kingAt = squareCorner(winnerKing, orientation);
      const far = Math.max(...[0, 7].flatMap((x) => [0, 7].map((y) => Math.hypot(x - kingAt.x, y - kingAt.y))));
      const riders = new Map(pieces.map((el) => {
        const corner = squareCorner(el.cgKey, orientation);
        return [`${corner.x},${corner.y}`, el];
      }));
      // A window onto a board-sized `picture`, showing the square at col, row.
      const pane = (className, parent, picture, col, row) => {
        const face = element(className, parent);
        const copy = picture.cloneNode(true);
        copy.style.left = `${-col * 100}%`;
        copy.style.top = `${-row * 100}%`;
        face.append(copy);
        return face;
      };

      // Under the panels, the picture they're turning to: the art on the way out, the board on the
      // way back, so the gaps between panels at different angles (and the seams between flat ones)
      // show the picture rather than tearing it open onto the dark arena.
      const under = element("panel-under", stage);
      under.append(floor.cloneNode(true));
      const underArt = art.cloneNode(true);
      under.append(underArt);
      const at = (t) => t / ms;
      const underAnimation = underArt.animate([
        { opacity: 0 }, { opacity: 0, offset: at(PANEL.out) }, { opacity: 1, offset: at(PANEL.out + 1) },
        { opacity: 1, offset: at(PANEL.back) }, { opacity: 0, offset: at(PANEL.back + 1) }, { opacity: 0 },
      ], { duration: ms });

      const panels = Array.from({ length: 64 }, (_, i) => {
        const col = i % 8, row = Math.floor(i / 8);
        const fromKing = Math.hypot(col - kingAt.x, row - kingAt.y);
        const p = { out: PANEL.out + PANEL.outStep * fromKing, back: PANEL.back + PANEL.backStep * (far - fromKing) };
        const panel = element("flip-panel", stage);
        panel.style.left = `${col * 12.5}%`;
        panel.style.top = `${row * 12.5}%`;
        const front = pane("panel-face", panel, floor, col, row);
        const back = pane("panel-face back", panel, art, col, row);
        const source = riders.get(`${col},${row}`);
        if (source) {
          const piece = document.createElement("piece");
          piece.className = source.className;
          front.append(piece);
        }
        return panelAnimations(panel, [element("panel-shade", front), element("panel-shade", back)], p);
      });

      return [
        stage.animate(sampleFrames(ms, (t) => stageFrame(camera(t), middle)), { duration: ms }),
        ...panels.flat(),
        underAnimation,
        ...standFinish({ ms, flat: PANEL.flat, lines, flash, over, boardEl }),
      ];
    },
  },
  onFire: {
    name: "On fire",
    // Never ends: a golden halo pulses round the winner while the loser burns. The flames are
    // drawn twice, a full fire behind the king and a thinner one in front, so they wrap round it.
    play({ under, over }, { centre, loser }) {
      under.classList.add("unclipped");
      over.classList.add("unclipped");
      const halo = element("halo", under);
      halo.style.left = `${centre.x * 100}%`;
      halo.style.top = `${centre.y * 100}%`;
      const rays = element("halo-rays", halo);
      const ring = element("halo-ring", halo);
      const fire = makeFire(7);
      const margin = 0.25;
      return [
        halo.animate([{ scale: 0, opacity: 0 }, { scale: 1, opacity: 1 }],
          { duration: 700, easing: "cubic-bezier(.3, 1.6, .6, 1)", fill: "forwards" }),
        ring.animate([{ scale: 0.92, opacity: 0.75 }, { scale: 1.08, opacity: 1 }],
          { duration: 1400, iterations: Infinity, direction: "alternate", easing: "ease-in-out" }),
        rays.animate([{ rotate: "0deg" }, { rotate: "360deg" }],
          { duration: 16000, iterations: Infinity }),
        new CanvasAnimation(under, Infinity, (ctx, size, now) => drawFire(ctx, size, now, fire, loser, false), margin),
        new CanvasAnimation(over, Infinity, (ctx, size, now) => drawFire(ctx, size, now, fire, loser, true), margin),
      ];
    },
  },
  ko: {
    name: "SF4 K.O.",
    // Ultra Street Fighter 4's K.O.: the final blow freezes in a strobe, the screen shakes, the
    // scene sinks into a red burst and the word slams in from huge, overshoots and settles.
    play({ over }, { loser, boardEl }) {
      const ms = 3600;
      const backdrop = element("ko-backdrop", over);
      // The backdrop overhangs the board by 60% on each side (so it can turn); place the burst on
      // the mated king in its own coordinates.
      const inBackdrop = (p) => `${((0.6 + p) / 2.2) * 100}%`;
      backdrop.style.setProperty("--x", inBackdrop(loser.x));
      backdrop.style.setProperty("--y", inBackdrop(loser.y));
      const flash = element("ko-flash", over);
      const word = element("ko-word", over);
      word.innerHTML = "<span>CHECK</span><span>MATE</span>";
      const at = (t) => t / ms;
      return [
        flash.animate([
          { background: "#fff", opacity: 1 },
          { background: "#fff", opacity: 1, offset: at(60) },
          { background: "#000", opacity: 1, offset: at(61) },
          { background: "#000", opacity: 1, offset: at(120) },
          { background: "#fff", opacity: 1, offset: at(121) },
          { background: "#fff", opacity: 0, offset: at(320) },
          { background: "#fff", opacity: 0, offset: at(2700) },
          { background: "#fff", opacity: 0.9, offset: at(2760) },
          { background: "#fff", opacity: 0 },
        ], { duration: ms, fill: "forwards" }),
        backdrop.animate([
          { opacity: 0, rotate: "0deg" },
          { opacity: 0.9, offset: at(160) },
          { opacity: 0.9, offset: at(2700) },
          { opacity: 0, rotate: "12deg" },
        ], { duration: ms, fill: "forwards" }),
        word.animate([
          { scale: 4, opacity: 0 },
          { scale: 4, opacity: 0, offset: at(140) },
          { scale: 0.88, opacity: 1, offset: at(300), easing: "ease-out" },
          { scale: 1.04, opacity: 1, offset: at(400) },
          { scale: 1, opacity: 1, offset: at(480) },
          { scale: 1.03, opacity: 1, offset: at(2700) },
          { scale: 1.6, opacity: 0 , filter: "brightness(3)" },
        ], { duration: ms, fill: "forwards" }),
        boardEl.animate([
          { translate: "0 0" }, { translate: "-2.5% 1.5%" }, { translate: "2% -2%" },
          { translate: "-1.5% -1%" }, { translate: "1% 1.5%" }, { translate: "-0.5% 0" },
          { translate: "0 0" },
        ], { duration: 420, delay: 280, easing: "linear" }),
      ];
    },
  },
  fireworks: {
    name: "Fireworks",
    play({ over }) {
      const show = makeShow(20261122);
      const end = Math.max(...show.map((s) => s.launch + s.rise + Math.max(...s.sparks.map((p) => p.life))));
      const draw = (ctx, size, now) => {
        // Night falls on the board, then lifts as the last sparks die.
        const night = 0.75 * Math.min(1, now / 0.6, Math.max(0, (end - now) / 1.2));
        ctx.globalCompositeOperation = "source-over";
        ctx.fillStyle = `rgb(4 6 22 / ${night})`;
        ctx.fillRect(0, 0, size, size);
        ctx.globalCompositeOperation = "lighter";
        ctx.lineCap = "round";
        show.forEach((shell) => drawShell(ctx, size, shell, now));
      };
      return [new CanvasAnimation(over, end * 1000, draw)];
    },
  },
  sunburst: {
    name: "Sunburst",
    play({ under }, { centre }) {
      const burst = element("sunburst", under);
      burst.style.left = `${centre.x * 100}%`;
      burst.style.top = `${centre.y * 100}%`;
      const rays = element("rays", burst);
      const glow = element("glow", burst);
      return [
        burst.animate([
          { scale: 0, opacity: 0 },
          { scale: 1.08, opacity: 1, offset: 0.18 },
          { scale: 1, opacity: 1, offset: 0.26 },
          { scale: 1, opacity: 1, offset: 0.8 },
          { scale: 1.1, opacity: 0 },
        ], { duration: 3200, easing: "ease-out", fill: "forwards" }),
        rays.animate([{ rotate: "0deg" }, { rotate: "45deg" }], { duration: 3200, fill: "forwards" }),
        glow.animate([{ scale: 1 }, { scale: 1.25 }, { scale: 1 }],
          { duration: 900, iterations: 3, easing: "ease-in-out", delay: 300 }),
      ];
    },
  },
};

// The game page (index.html, play.js) plays one of these when a human wins: the beaten bot's own,
// or one of play.js's WIN_ANIMATIONS at random after beating a human; the others (on fire, K.O.,
// sunburst, standees, rising blocks, thick pieces, flip panels, inverting sunburst, throne stairs,
// shatter and rewind, pencil sketch, super cut-in, manga panels, paint splash, Rubik's ranks, manga ink,
// 8-bit, bazooka, woodcut, blueprint, stained glass, halftone, rubber stamp, Boing ball, copper
// bars, rotozoomer, plasma, Hyper Demon) are experiments, shown only on the demo page.

/* When a handle ends, in ms from the start (Infinity for one that never does). */
function endTime(handle) {
  if (typeof handle.endTime === "number") return handle.endTime;
  return handle.effect?.getComputedTiming().endTime ?? 0;
}

/* Play animation `id` over a chessground board whose game has just ended in mate: `winnerKing`
   and `loserKing` are the kings' squares, `boardEl` the element chessground was given, and
   `restoreBoard` puts the final position back (Replay drives the board). `replay` is the game for
   Replay: { startFen, variant, moves (SAN, space-separated), white, black, date, result }.
   Returns { finished, stop }: `finished` resolves once the animation has ended and its layers are
   gone, whether it ran out or stop() cut it short. */
export function playWin(id, { cg, boardEl, winnerKing, loserKing, restoreBoard, replay }) {
  const container = boardEl.querySelector("cg-container");
  const layers = { under: element("fx", container), over: element("fx over", container) };
  const orientation = cg.state.orientation;
  const handles = ANIMATIONS[id].play(layers, {
    centre: squareCentre(winnerKing, orientation), loser: squareCentre(loserKing, orientation),
    pieces: [...container.querySelectorAll("cg-board piece")], winnerKing, loserKing, orientation,
    cgBoard: container.querySelector("cg-board"), coords: [...container.querySelectorAll("coords")],
    cg, restoreBoard, boardEl, replay,
  });
  const ms = Math.min(20000, Math.max(0, ...handles.map(endTime)));
  let resolve;
  const finished = new Promise((r) => { resolve = r; });
  let stopped = false;
  const stop = () => {
    if (stopped) return;
    stopped = true;
    clearTimeout(timer);
    handles.forEach((h) => h.cancel());
    layers.under.remove();
    layers.over.remove();
    restoreBoard();
    resolve();
  };
  const timer = setTimeout(stop, ms + 150);
  return { finished, stop };
}
