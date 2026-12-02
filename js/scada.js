/*
 * Interactive SCADA architecture of a utility-scale PV plant.
 * Five levels, from field devices up to the grid operator. Animated packets
 * show telemetry going up (cyan) and setpoints coming down (amber).
 */

const svg = document.getElementById('arch-svg');
const info = document.getElementById('arch-info');
const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
const NS = 'http://www.w3.org/2000/svg';

const LANES = [
  { id: 'L4', name: 'Grid' },
  { id: 'L3', name: 'Plant control' },
  { id: 'L2', name: 'Network' },
  { id: 'L1', name: 'Control' },
  { id: 'L0', name: 'Field' },
];
const LANE_Y = (i) => 14 + i * 104;
const NODE_H = 62;

// lane, x, width, title, subtitle, details
const NODES = {
  tso: {
    lane: 0, x: 150, w: 210, label: 'TSO / DSO', sub: 'Grid-operator control centre',
    title: 'Grid operator (TSO / DSO)',
    text: 'Watches the plant in real time and sends active/reactive power setpoints and curtailment orders.',
    protocols: ['IEC 60870-5-104'],
    mine: 'Derived the PPC/SCADA compliance requirements from the grid-connection contract and handled technical queries with the Bulgarian TSO (ESO).',
  },
  substation: {
    lane: 0, x: 420, w: 210, label: 'HV substation', sub: 'Point of connection',
    title: 'HV substation',
    text: 'Step-up transformers, breakers and protection relays where the plant meets the grid. Bay controllers report status and measurements.',
    protocols: ['IEC 61850 MMS / GOOSE', 'IEC 60870-5-104'],
    mine: 'Interfaced SCADA and PPC with the HV substation of a 130 MWp Type-D plant; RTU engineering for a 26-park portfolio on a 33/150 kV substation.',
  },
  portal: {
    lane: 0, x: 700, w: 220, label: 'O&M portal', sub: 'Remote monitoring',
    title: 'O&M monitoring portal',
    text: 'Remote monitoring for operations and maintenance: production, alarms, availability and performance ratio.',
    protocols: ['OPC UA', 'VPN / HTTPS'],
    mine: 'Built a web dashboard that combines several monitoring platforms into one fleet view, with monthly performance and fault reports.',
  },
  scada: {
    lane: 1, x: 150, w: 210, label: 'SCADA + HMI', sub: 'Server & operator screens',
    title: 'SCADA server & HMI',
    text: 'Collects every signal in the plant, raises alarms and gives operators a live view of the whole plant.',
    protocols: ['Modbus TCP', 'IEC 61850', 'OPC UA'],
    mine: 'Engineered the plant SCADA architecture, defined device and signal lists, and led the SCADA vendor evaluation and subcontract review.',
  },
  ppc: {
    lane: 1, x: 420, w: 210, label: 'PPC', sub: 'Power Plant Controller',
    title: 'Power Plant Controller (PPC)',
    text: 'The closed-loop brain of the plant. It measures at the point of connection and dispatches P/Q setpoints to all inverters to meet the grid code: power limits, ramp rates, voltage/Q control and frequency response.',
    protocols: ['Modbus TCP', 'IEC 61850'],
    mine: 'Designed the PPC architecture and its interfaces to the substation and grid operator. Try a simulated PPC in the next section.',
  },
  historian: {
    lane: 1, x: 700, w: 220, label: 'Historian', sub: 'Time-series database',
    title: 'Data historian',
    text: 'Stores every measurement as time-series data for reporting, performance analysis and audits.',
    protocols: ['OPC UA', 'SQL'],
    mine: 'Defined the data-retention profiles and the historian interface.',
  },
  ring: {
    lane: 2, x: 150, w: 770, label: 'Fibre-optic ring', sub: 'Managed industrial switches · redundant ring',
    title: 'Fibre-optic ring network',
    text: 'A redundant ring of managed industrial switches links every inverter station to the control room, so a single broken cable never takes the plant offline.',
    protocols: ['Ethernet over fibre', 'Ring redundancy'],
    mine: 'Designed the fibre-optic ring topology and the fibre/communications cable schedules.',
  },
  rtu: {
    lane: 3, x: 150, w: 160, label: 'RTU', sub: 'Remote Terminal Unit',
    title: 'Remote Terminal Unit (RTU)',
    text: 'Gathers plant signals and exchanges them with the grid operator; enforces dispatch setpoints for DSO-connected plants.',
    protocols: ['IEC 60870-5-104', 'Modbus TCP / RTU'],
    mine: 'Designed and deployed HEDNO-approved RTU solutions for 15+ MW of PV, with automated setpoint handling and real-time compliance monitoring.',
  },
  station: {
    lane: 3, x: 345, w: 200, label: 'Station controller', sub: 'PLC / data logger per block',
    title: 'Inverter-station controller',
    text: 'A PLC or data logger in each inverter station polls the inverters, meters and sensors of its block over serial and Ethernet links.',
    protocols: ['Modbus RTU', 'RS485', 'Modbus TCP'],
    mine: 'Troubleshoot inverter communication issues over RS485/Modbus across an operating PV fleet.',
  },
  ncu: {
    lane: 3, x: 580, w: 160, label: 'Tracker NCU', sub: 'Tracker network unit',
    title: 'Tracker controller (NCU)',
    text: 'Coordinates all tracker rows: sun tracking, backtracking and stow in high wind.',
    protocols: ['Modbus TCP', 'RS485 / wireless'],
  },
  nvr: {
    lane: 3, x: 775, w: 145, label: 'Security NVR', sub: 'Video & intrusion',
    title: 'Security system (NVR)',
    text: 'Records the CCTV cameras and perimeter-intrusion alarms and reports them to the plant SCADA.',
    protocols: ['IP video', 'Fibre-optic'],
    mine: 'Designed the CCTV and perimeter-security systems end to end, from equipment selection to fibre and power routing.',
  },
  meters: {
    lane: 4, x: 150, w: 145, label: 'Meters & relays', sub: 'MV measurement',
    title: 'Power meters & protection',
    text: 'Revenue-grade meters and protection relays measure the energy and protect the MV network.',
    protocols: ['Modbus TCP', 'IEC 61850'],
    mine: 'Specified the power meters and MV surge protection, and reviewed MV/LV switchgear drawings.',
  },
  inverters: {
    lane: 4, x: 315, w: 150, label: 'Inverters', sub: 'DC → AC',
    title: 'Inverters',
    text: 'Convert the DC from the PV strings to AC and follow the PPC\'s active and reactive power setpoints.',
    protocols: ['Modbus RTU', 'RS485', 'Modbus TCP'],
    mine: 'Prepared DC string and AC circuit test programs and analysed I-V curves during commissioning.',
  },
  meteo: {
    lane: 4, x: 485, w: 120, label: 'Meteo', sub: 'Irradiance & weather',
    title: 'Meteorological station',
    text: 'Pyranometers (POA & GHI), module temperature, wind and ambient sensors: the reference for the performance ratio.',
    protocols: ['Modbus RTU', 'RS485'],
    mine: 'Designed the meteo station: sensor selection, positioning, cabling and BOQ.',
  },
  tcu: {
    lane: 4, x: 625, w: 125, label: 'Trackers', sub: 'Row controllers',
    title: 'Tracker control units',
    text: 'A motor controller on every tracker row turns the panels to follow the sun.',
    protocols: ['RS485 / wireless'],
  },
  cctv: {
    lane: 4, x: 770, w: 150, label: 'CCTV & fence', sub: 'Cameras · intrusion',
    title: 'CCTV & perimeter',
    text: 'Cameras, poles and perimeter-intrusion detection around the plant.',
    protocols: ['IP video', 'Fibre-optic'],
    mine: 'Managed procurement of camera poles, enclosures and security equipment.',
  },
};

// [from, to, protocol, flow]  flow: 'up' = telemetry, 'down' = setpoints, 'both'
const LINKS = [
  ['meters', 'rtu', 'Modbus TCP', 'up'],
  ['inverters', 'station', 'Modbus RTU', 'both'],
  ['meteo', 'station', 'Modbus RTU', 'up'],
  ['tcu', 'ncu', 'RS485', 'both'],
  ['cctv', 'nvr', 'IP video', 'up'],
  ['rtu', 'ring', 'Fibre', 'both'],
  ['station', 'ring', 'Fibre', 'both'],
  ['ncu', 'ring', 'Fibre', 'both'],
  ['nvr', 'ring', 'Fibre', 'up'],
  ['ring', 'scada', 'Modbus TCP', 'up'],
  ['ring', 'ppc', 'Modbus TCP', 'both'],
  ['ring', 'historian', 'OPC UA', 'up'],
  ['scada', 'tso', 'IEC 104', 'both'],
  ['ppc', 'substation', 'IEC 61850', 'both'],
  ['historian', 'portal', 'OPC UA', 'up'],
  ['substation', 'tso', 'IEC 104', 'up'],
];

const el = (tag, attrs = {}, parent) => {
  const n = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v);
  if (parent) parent.appendChild(n);
  return n;
};

function box(id) {
  const n = NODES[id];
  const y = LANE_Y(n.lane) + 15;
  return { x: n.x, y, w: n.w, h: NODE_H, cx: n.x + n.w / 2, cy: y + NODE_H / 2 };
}

function build() {
  // Glow filter
  const defs = el('defs', {}, svg);
  const f = el('filter', { id: 'glow', x: '-30%', y: '-30%', width: '160%', height: '160%' }, defs);
  el('feGaussianBlur', { stdDeviation: '4', result: 'b' }, f);
  const merge = el('feMerge', {}, f);
  el('feMergeNode', { in: 'b' }, merge);
  el('feMergeNode', { in: 'SourceGraphic' }, merge);

  // Lanes
  const lanes = el('g', { class: 'lanes' }, svg);
  LANES.forEach((lane, i) => {
    const y = LANE_Y(i);
    el('rect', { x: 0, y, width: 940, height: 92, rx: 12, class: 'lane' }, lanes);
    const t = el('text', { x: 18, y: y + 42, class: 'lane-id' }, lanes);
    t.textContent = lane.id;
    const n = el('text', { x: 18, y: y + 60, class: 'lane-name' }, lanes);
    n.textContent = lane.name.toUpperCase();
  });

  // Links (drawn under the nodes)
  const linkLayer = el('g', { class: 'links' }, svg);
  const packetLayer = el('g', { class: 'packets' }, svg);
  for (const [a, b, proto, flow] of LINKS) {
    const A = box(a), B = box(b);
    let d;
    if (NODES[a].lane === NODES[b].lane) {
      // same level: horizontal link between facing edges
      const [l, r] = A.cx < B.cx ? [A, B] : [B, A];
      d = `M${l.x + l.w},${l.cy} L${r.x},${r.cy}`;
    } else {
      // from the lower node (higher lane index) up to the upper node
      const lower = NODES[a].lane > NODES[b].lane ? a : b;
      const upper = lower === a ? b : a;
      const L = box(lower), U = box(upper);
      const lx = NODES[lower].w > 400 ? clampX(U.cx, L) : L.cx;
      const ux = NODES[upper].w > 400 ? clampX(L.cx, U) : U.cx;
      const y1 = L.y, y2 = U.y + U.h, my = (y1 + y2) / 2;
      d = `M${lx},${y1} C${lx},${my} ${ux},${my} ${ux},${y2}`;
    }
    const path = el('path', { d, class: 'link', 'data-a': a, 'data-b': b }, linkLayer);
    path.dataset.proto = proto;

    if (reduceMotion) continue;
    // Packets travel along the path: telemetry follows the path, setpoints go backwards.
    const flows = flow === 'both' ? ['up', 'down'] : [flow];
    // Paths are drawn lower→upper, except same-lane links which go left→right.
    for (const dir of flows) {
      const dot = el('circle', { r: 3.2, class: `packet ${dir}`, 'data-a': a, 'data-b': b }, packetLayer);
      const dur = (2.4 + Math.random() * 1.8).toFixed(2);
      const anim = el('animateMotion', {
        dur: `${dur}s`, repeatCount: 'indefinite', path: d, begin: `-${(Math.random() * dur).toFixed(2)}s`,
        keyPoints: dir === 'up' ? '0;1' : '1;0', keyTimes: '0;1', calcMode: 'linear',
      }, dot);
      if (NODES[a].lane === NODES[b].lane) {
        // horizontal: "up" means towards b (the operator)
        const leftToB = box(b).cx > box(a).cx;
        anim.setAttribute('keyPoints', (dir === 'up') === leftToB ? '0;1' : '1;0');
      }
    }
  }

  // Nodes
  const nodeLayer = el('g', { class: 'nodes' }, svg);
  for (const [id, n] of Object.entries(NODES)) {
    const B = box(id);
    const g = el('g', { class: 'node', tabindex: '0', role: 'button', 'data-id': id, 'aria-label': `${n.title}: show details` }, nodeLayer);
    el('rect', { x: B.x, y: B.y, width: B.w, height: B.h, rx: 10, class: 'node-box' }, g);
    el('circle', { cx: B.x + 14, cy: B.y + 16, r: 3.5, class: 'node-led' }, g);
    const t = el('text', { x: B.x + 26, y: B.y + 21, class: 'node-label' }, g);
    t.textContent = n.label;
    const s = el('text', { x: B.x + 14, y: B.y + 44, class: 'node-sub' }, g);
    s.textContent = n.sub;

    g.addEventListener('mouseenter', () => select(id));
    g.addEventListener('focus', () => select(id));
    g.addEventListener('click', () => select(id));
    g.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); select(id); } });
  }
}

function clampX(x, B) { return Math.min(B.x + B.w - 30, Math.max(B.x + 30, x)); }

function connections(id) {
  return LINKS.filter(([a, b]) => a === id || b === id)
    .map(([a, b, proto]) => ({ other: a === id ? b : a, proto }));
}

let current = null;
function select(id) {
  if (current === id) return;
  current = id;
  svg.classList.add('has-focus');
  svg.querySelectorAll('.node').forEach((n) => n.classList.toggle('active', n.dataset.id === id));
  const related = new Set([id]);
  svg.querySelectorAll('.link, .packet').forEach((p) => {
    const hot = p.dataset.a === id || p.dataset.b === id;
    p.classList.toggle('hot', hot);
    if (hot) { related.add(p.dataset.a); related.add(p.dataset.b); }
  });
  svg.querySelectorAll('.node').forEach((n) => n.classList.toggle('related', related.has(n.dataset.id) && n.dataset.id !== id));

  const n = NODES[id];
  const conns = connections(id);
  info.innerHTML = `
    <p class="arch-level">${LANES[n.lane].id} · ${LANES[n.lane].name}</p>
    <h3>${n.title}</h3>
    <p class="arch-text">${n.text}</p>
    <p class="arch-sub">Speaks</p>
    <ul class="chips chips-proto">${n.protocols.map((p) => `<li>${p}</li>`).join('')}</ul>
    <p class="arch-sub">Connected to</p>
    <ul class="arch-conns">${conns.map((c) => `<li><button type="button" data-go="${c.other}">${NODES[c.other].label}</button><span>${c.proto}</span></li>`).join('')}</ul>
    ${n.mine ? `<div class="arch-mine"><p class="arch-sub">My work here</p><p>${n.mine}</p></div>` : ''}
  `;
  info.querySelectorAll('[data-go]').forEach((b) => b.addEventListener('click', () => {
    select(b.dataset.go);
    svg.querySelector(`.node[data-id="${b.dataset.go}"]`)?.focus({ preventScroll: true });
  }));
}

build();
select('ppc');
