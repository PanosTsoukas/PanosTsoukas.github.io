/*
 * A simplified Power Plant Controller for a 130 MWp PV plant (time-lapse x30).
 *
 * target = min(available power, operator setpoint, LFSM-O limit)
 * - rises are limited by the grid-code ramp rate (%Pmax/min)
 * - falls follow the sun immediately: PV can't hold power through a cloud
 * - over-frequency (LFSM-O): above 50.2 Hz the plant reduces power along a 2 % droop
 */

const $ = (id) => document.getElementById(id);
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

const PMAX = 130;          // MW
const CLEAR_SKY = 118;     // MW available on a clear day at this hour
const TIME_SCALE = 30;     // simulated seconds per real second
const WINDOW = 1200;       // simulated seconds shown (20 min)
const SAMPLE = 2;          // simulated seconds between chart samples
const F_NOM = 50, F_LFSM = 50.2, DROOP = 0.02;

const ui = {
  canvas: $('ppc-canvas'), sp: $('sp'), rr: $('rr'), spOut: $('sp-out'), rrOut: $('rr-out'),
  avail: $('r-avail'), spv: $('r-sp'), out: $('r-out'), f: $('r-f'),
  state: $('ppc-state'), explain: $('ppc-explain'),
};
const ctx = ui.canvas.getContext('2d');

const sim = { t: 0, out: 0, avail: CLEAR_SKY, f: F_NOM, cloudAt: -1e9, freqAt: -1e9, pref: 0, state: 'mppt', hist: [], nextSample: 0 };

function setpointMW() { return (Number(ui.sp.value) / 100) * PMAX; }
function rampMWperS() { return (Number(ui.rr.value) / 100) * PMAX / 60; }

function cloudFactor(x) {
  // dims over 40 s, holds 60 s, recovers over 140 s
  if (x < 0 || x > 240) return 1;
  const depth = 0.66;
  let e;
  if (x < 40) e = x / 40;
  else if (x < 100) e = 1;
  else e = 1 - (x - 100) / 140;
  e = e * e * (3 - 2 * e);
  return 1 - depth * e;
}

function freqAt(t) {
  const x = t - sim.freqAt;
  const wobble = 0.006 * Math.sin(t / 23) + 0.004 * Math.sin(t / 7.1);
  if (x < 0 || x > 900) return F_NOM + wobble;
  return F_NOM + 0.42 * (1 - Math.exp(-x / 8)) * Math.exp(-x / 200) + wobble;
}

function step(dt) {
  sim.t += dt;
  const t = sim.t;
  sim.avail = CLEAR_SKY * (0.985 + 0.015 * Math.sin(t / 95)) * cloudFactor(t - sim.cloudAt);
  sim.f = freqAt(t);

  const sp = setpointMW();
  let target = Math.min(sim.avail, sp);
  let lfsm = false;
  if (sim.f > F_LFSM) {
    const dP = sim.pref * ((sim.f - F_LFSM) / F_NOM) / DROOP;
    const lim = Math.max(sim.pref - dP, 0);
    if (lim < target) { target = lim; lfsm = true; }
  }

  if (target > sim.out) sim.out = Math.min(target, sim.out + rampMWperS() * dt);
  else sim.out = Math.max(target, sim.out - PMAX * 0.05 * dt);

  // Why is the plant where it is?
  const cloudy = cloudFactor(t - sim.cloudAt) < 0.97;
  if (lfsm) sim.state = 'lfsm';
  else if (sim.out < target - 0.6) sim.state = 'ramp';
  else if (cloudy && sim.avail <= sp) sim.state = 'cloud';
  else if (sp < sim.avail - 0.5) sim.state = 'curtailed';
  else sim.state = 'mppt';

  if (t >= sim.nextSample) {
    sim.nextSample = t + SAMPLE;
    sim.hist.push({ avail: sim.avail, sp, out: sim.out });
    if (sim.hist.length > WINDOW / SAMPLE) sim.hist.shift();
  }
}

function advance(simSeconds) {
  const n = Math.ceil(simSeconds);
  for (let i = 0; i < n; i++) step(simSeconds / n);
}

const STATES = {
  mppt:      { kind: 'ok',   label: 'Following the sun', text: '<strong>Following the sun.</strong> The setpoint is above what the sun can give, so every inverter runs at its maximum power point.' },
  curtailed: { kind: 'info', label: 'Curtailed',         text: '<strong>Curtailed.</strong> The grid operator\'s setpoint is below the available power, so the PPC holds the plant exactly at the setpoint.' },
  ramp:      { kind: 'info', label: 'Ramp-rate limited', text: '<strong>Ramp-rate limited.</strong> Output is climbing towards the target, but the grid code only allows a limited increase per minute to keep the grid stable.' },
  cloud:     { kind: 'warn', label: 'Cloud transient',   text: '<strong>Cloud transient.</strong> A cloud cuts the available power and output falls with it. PV alone can\'t hold power through a cloud; a battery (BESS) could.' },
  lfsm:      { kind: 'warn', label: 'LFSM-O active',     text: '<strong>LFSM-O active.</strong> Grid frequency is above 50.2 Hz, so the PPC reduces active power along a 2 % droop to help pull frequency back down.' },
};

let shownState = '';
function render() {
  ui.avail.textContent = sim.avail.toFixed(1);
  ui.spv.textContent = setpointMW().toFixed(0);
  ui.out.textContent = sim.out.toFixed(1);
  ui.f.textContent = sim.f.toFixed(2);
  ui.f.parentElement.parentElement.classList.toggle('alarm', sim.f > F_LFSM);
  if (shownState !== sim.state) {
    shownState = sim.state;
    const s = STATES[sim.state];
    ui.state.textContent = s.label;
    ui.state.dataset.kind = s.kind;
    ui.explain.innerHTML = `<p>${s.text}</p>`;
  }
  draw();
}

/* ---------- Chart ---------- */
let W = 0, H = 0, dpr = 1;
function resize() {
  const r = ui.canvas.getBoundingClientRect();
  dpr = Math.min(devicePixelRatio || 1, 2);
  W = r.width; H = r.height;
  ui.canvas.width = Math.round(W * dpr);
  ui.canvas.height = Math.round(H * dpr);
  draw();
}

function draw() {
  if (!W) return;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, W, H);
  const padL = 40, padR = 10, padT = 10, padB = 22;
  const cw = W - padL - padR, ch = H - padT - padB;
  const YMAX = 140;
  const X = (i) => padL + (i / (WINDOW / SAMPLE - 1)) * cw;
  const Y = (v) => padT + ch - (v / YMAX) * ch;

  // grid
  ctx.font = '11px "JetBrains Mono", monospace';
  ctx.textAlign = 'right';
  ctx.textBaseline = 'middle';
  for (let v = 0; v <= YMAX; v += 35) {
    ctx.strokeStyle = 'rgba(255,255,255,0.07)';
    ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(padL, Y(v)); ctx.lineTo(W - padR, Y(v)); ctx.stroke();
    ctx.fillStyle = 'rgba(167,179,198,0.75)';
    ctx.fillText(String(v), padL - 8, Y(v));
  }
  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';
  [['-20 min', 0], ['-10 min', 0.5], ['now', 1]].forEach(([s, f]) => ctx.fillText(s, padL + f * cw, H - 5));
  ctx.save();
  ctx.translate(11, padT + ch / 2);
  ctx.rotate(-Math.PI / 2);
  ctx.fillText('MW', 0, 0);
  ctx.restore();

  const h = sim.hist;
  if (h.length < 2) return;
  const off = WINDOW / SAMPLE - h.length;

  // output area
  const grad = ctx.createLinearGradient(0, padT, 0, padT + ch);
  grad.addColorStop(0, 'rgba(70,224,255,0.32)');
  grad.addColorStop(1, 'rgba(70,224,255,0)');
  ctx.beginPath();
  ctx.moveTo(X(off), Y(0));
  h.forEach((s, i) => ctx.lineTo(X(off + i), Y(s.out)));
  ctx.lineTo(X(off + h.length - 1), Y(0));
  ctx.closePath();
  ctx.fillStyle = grad;
  ctx.fill();

  const line = (key, color, width, dash = [], stepped = false) => {
    ctx.beginPath();
    h.forEach((s, i) => {
      const x = X(off + i), y = Y(s[key]);
      if (i === 0) ctx.moveTo(x, y);
      else if (stepped) { ctx.lineTo(x, Y(h[i - 1][key])); ctx.lineTo(x, y); }
      else ctx.lineTo(x, y);
    });
    ctx.setLineDash(dash);
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.stroke();
    ctx.setLineDash([]);
  };
  line('avail', 'rgba(255,181,71,0.9)', 1.5, [5, 4]);
  line('sp', 'rgba(238,243,251,0.65)', 1.5, [], true);
  ctx.shadowColor = 'rgba(70,224,255,0.8)';
  ctx.shadowBlur = 8;
  line('out', '#46e0ff', 2.2);
  ctx.shadowBlur = 0;

  // live dot
  const last = h[h.length - 1];
  ctx.beginPath();
  ctx.arc(X(off + h.length - 1), Y(last.out), 4, 0, Math.PI * 2);
  ctx.fillStyle = '#ffffff';
  ctx.fill();
}

/* ---------- Controls ---------- */
function syncLabels() {
  ui.spOut.textContent = `${ui.sp.value} %`;
  ui.rrOut.textContent = `${ui.rr.value} %/min`;
}
ui.sp.addEventListener('input', () => { syncLabels(); render(); });
ui.rr.addEventListener('input', syncLabels);
$('btn-cloud').addEventListener('click', () => { sim.cloudAt = sim.t; });
$('btn-freq').addEventListener('click', () => { sim.freqAt = sim.t; sim.pref = sim.out; });
$('btn-curt').addEventListener('click', () => { ui.sp.value = 40; syncLabels(); });
$('btn-reset').addEventListener('click', reset);

function reset() {
  ui.sp.value = 100; ui.rr.value = 10; syncLabels();
  Object.assign(sim, { t: 0, out: 0, cloudAt: -1e9, freqAt: -1e9, hist: [], nextSample: 0 });
  sim.out = CLEAR_SKY * 0.985;
  advance(WINDOW);          // pre-fill 20 minutes of steady history
  render();
}

/* ---------- Run only while visible ---------- */
let visible = false, last = 0, raf = 0;
function loop(now) {
  const dt = Math.min((now - last) / 1000, 0.1);
  last = now;
  advance(dt * TIME_SCALE);
  render();
  raf = visible ? requestAnimationFrame(loop) : 0;
}
new IntersectionObserver(([e]) => {
  visible = e.isIntersecting;
  if (visible && !raf) { last = performance.now(); raf = requestAnimationFrame(loop); }
}, { threshold: 0.05 }).observe(ui.canvas);

new ResizeObserver(resize).observe(ui.canvas);
reset();
resize();
