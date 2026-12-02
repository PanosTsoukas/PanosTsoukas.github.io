/*
 * "From Sun to Grid": the 3D background of the whole site.
 *
 * A utility-scale PV plant with single-axis trackers. On load the sun rises
 * and the trackers wake up row by row. As the page scrolls, the camera flies
 * along a path through the plant and the sun travels across the sky, from
 * morning (hero) through midday to sunset (contact). Energy pulses run along
 * the cables to the MV station; the hero's SCADA card shows simulated values.
 */
import * as THREE from 'three';

const $ = (id) => document.getElementById(id);
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const lerp = (a, b, t) => a + (b - a) * t;
const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const easeInOut = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const easeOut = (t) => 1 - Math.pow(1 - t, 3);

const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
const small = matchMedia('(max-width: 760px)').matches;
const coarse = matchMedia('(pointer: coarse)').matches;

function announceReady() {
  window.__sceneReady = true;
  window.dispatchEvent(new Event('scene:ready'));
}

let renderer = null;
try {
  renderer = new THREE.WebGLRenderer({ canvas: $('scene'), antialias: !small, powerPreference: 'high-performance' });
} catch (err) {
  console.warn('WebGL unavailable, using the static background.', err);
  document.documentElement.classList.add('no-webgl');
  announceReady();
}
if (renderer) initScene(renderer);

function initScene(renderer) {
  renderer.setPixelRatio(Math.min(devicePixelRatio, small ? 1.5 : 1.75));
  renderer.setSize(innerWidth, innerHeight, false);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  renderer.shadowMap.enabled = !small;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;

  const scene = new THREE.Scene();
  scene.fog = new THREE.Fog(0x000000, 90, 380);
  scene.environmentIntensity = 0.9;
  const camera = new THREE.PerspectiveCamera(small ? 50 : 42, innerWidth / innerHeight, 0.1, 4000);

  /* ---- Sky colours keyed by sun elevation (rad) ---- */
  const C = (h) => new THREE.Color(h);
  const SKY = [
    { e: -0.07, top: C('#03050c'), hor: C('#0e152b') },  // night
    { e: 0.0,   top: C('#1a2a57'), hor: C('#f0874a') },  // dawn / dusk
    { e: 0.15,  top: C('#3567a8'), hor: C('#f5c993') },  // golden hour
    { e: 0.45,  top: C('#2e6cbd'), hor: C('#b9d4ec') },  // day
  ];
  const top = new THREE.Color();
  const hor = new THREE.Color();
  function skyAt(e) {
    let i = 0;
    while (i < SKY.length - 2 && e > SKY[i + 1].e) i++;
    const a = SKY[i], b = SKY[i + 1];
    const t = clamp((e - a.e) / (b.e - a.e), 0, 1);
    top.lerpColors(a.top, b.top, t);
    hor.lerpColors(a.hor, b.hor, t);
  }

  /* ---- Sky dome ---- */
  const skyUniforms = {
    uTop: { value: top }, uHor: { value: hor },
    uSunDir: { value: new THREE.Vector3(0, 0, -1) }, uGlow: { value: 0 },
  };
  const skyMat = new THREE.ShaderMaterial({
    uniforms: skyUniforms,
    side: THREE.BackSide,
    depthWrite: false,
    vertexShader: /* glsl */ `
      varying vec3 vDir;
      void main() {
        vDir = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uTop; uniform vec3 uHor; uniform vec3 uSunDir; uniform float uGlow;
      varying vec3 vDir;
      void main() {
        vec3 d = normalize(vDir);
        float h = clamp(d.y, 0.0, 1.0);
        vec3 col = mix(uHor, uTop, pow(h, 0.42));
        float s = max(dot(d, normalize(uSunDir)), 0.0);
        col += vec3(1.0, 0.55, 0.25) * (pow(s, 5.0) * 0.30 + pow(s, 48.0) * 0.55) * uGlow;
        col += vec3(1.0, 0.95, 0.85) * pow(s, 400.0) * 0.8;
        if (d.y < 0.0) col = mix(uHor, uHor * 0.35, clamp(-d.y * 5.0, 0.0, 1.0));
        gl_FragColor = vec4(col, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const skyGeo = new THREE.SphereGeometry(2000, 48, 24);
  const sky = new THREE.Mesh(skyGeo, skyMat);
  sky.frustumCulled = false;
  scene.add(sky);

  // A copy of the sky in its own scene, baked into an environment map so the panels reflect it.
  const envScene = new THREE.Scene();
  envScene.add(new THREE.Mesh(skyGeo, skyMat));
  const pmrem = new THREE.PMREMGenerator(renderer);
  let envRT = null;
  function bakeEnv() {
    const rt = pmrem.fromScene(envScene, 0.02);
    scene.environment = rt.texture;
    if (envRT) envRT.dispose();
    envRT = rt;
  }

  /* ---- Stars ---- */
  const STARS = 1400;
  const starPos = new Float32Array(STARS * 3);
  for (let i = 0; i < STARS; i++) {
    const u = Math.random() * Math.PI * 2;
    const v = Math.acos(Math.random() * 0.95);
    starPos.set([Math.sin(v) * Math.cos(u) * 1800, Math.cos(v) * 1800, Math.sin(v) * Math.sin(u) * 1800], i * 3);
  }
  const starGeo = new THREE.BufferGeometry();
  starGeo.setAttribute('position', new THREE.BufferAttribute(starPos, 3));
  const starMat = new THREE.PointsMaterial({ color: 0xcfe0ff, size: 1.6, sizeAttenuation: false, transparent: true, depthWrite: false, fog: false });
  const stars = new THREE.Points(starGeo, starMat);
  stars.frustumCulled = false;
  scene.add(stars);

  /* ---- Sun ---- */
  const sunCore = new THREE.Sprite(new THREE.SpriteMaterial({
    map: radialTexture([[0, '#fffaf0'], [0.55, '#ffe7b8'], [0.72, 'rgba(255,200,120,0.6)'], [1, 'rgba(255,170,90,0)']]),
    depthWrite: false, fog: false, toneMapped: false,
  }));
  const sunHalo = new THREE.Sprite(new THREE.SpriteMaterial({
    map: radialTexture([[0, 'rgba(255,255,255,1)'], [0.25, 'rgba(255,220,170,0.55)'], [1, 'rgba(255,160,80,0)']]),
    color: 0xffb070, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, fog: false,
  }));
  sunCore.scale.setScalar(95);
  sunHalo.scale.setScalar(700);
  scene.add(sunHalo, sunCore);

  /* ---- Distant ridges ---- */
  const ridgeNear = ridge(560, 34, 1.7, 7);
  const ridgeFar = ridge(820, 70, 1.1, 3);
  scene.add(ridgeFar, ridgeNear);

  /* ---- Lights ---- */
  const hemi = new THREE.HemisphereLight(0x223355, 0x1a1d18, 0.2);
  scene.add(hemi);
  const sunLight = new THREE.DirectionalLight(0xffb27a, 0);
  sunLight.castShadow = !small;
  sunLight.shadow.mapSize.set(2048, 2048);
  Object.assign(sunLight.shadow.camera, { left: -95, right: 95, top: 95, bottom: -95, near: 10, far: 450 });
  sunLight.shadow.bias = -0.0006;
  sunLight.shadow.normalBias = 0.04;
  sunLight.target.position.set(0, 0, -35);
  scene.add(sunLight, sunLight.target);

  /* ---- Ground ---- */
  const groundTex = noiseTexture();
  groundTex.wrapS = groundTex.wrapT = THREE.RepeatWrapping;
  groundTex.repeat.set(500, 500);
  const ground = new THREE.Mesh(
    new THREE.PlaneGeometry(5000, 5000),
    new THREE.MeshStandardMaterial({ color: 0x3a3f33, map: groundTex, roughness: 0.97, metalness: 0 })
  );
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  scene.add(ground);

  /* ---- PV array: single-axis trackers, rows run north-south ---- */
  const NX = small ? 9 : 15;      // tracker rows
  const NZ = small ? 9 : 12;      // tables per row
  const ROW_DX = 6.2, TABLE_DZ = 9, TABLE_LEN = 8.2, PANEL_W = 2.7, HUB = 1.8;
  const X0 = -((NX - 1) / 2) * ROW_DX;
  const Z_NEAR = 12;
  const Z_FAR = Z_NEAR - (NZ - 1) * TABLE_DZ;
  const rowX = (i) => X0 + i * ROW_DX;
  const MAX_TILT = THREE.MathUtils.degToRad(55);

  const frameMat = new THREE.MeshStandardMaterial({ color: 0xaeb6bf, metalness: 0.85, roughness: 0.35 });
  const backMat = new THREE.MeshStandardMaterial({ color: 0xdfe3e6, metalness: 0.1, roughness: 0.7 });
  const cellMat = new THREE.MeshPhysicalMaterial({
    map: cellTexture(renderer), metalness: 0.3, roughness: 0.16, clearcoat: 1, clearcoatRoughness: 0.06,
  });
  // BoxGeometry face order: +x, -x, +y (cells), -y (back sheet), +z, -z
  const panels = new THREE.InstancedMesh(
    new THREE.BoxGeometry(PANEL_W, 0.07, TABLE_LEN),
    [frameMat, frameMat, cellMat, backMat, frameMat, frameMat],
    NX * NZ
  );
  panels.castShadow = true;
  panels.receiveShadow = true;
  scene.add(panels);

  const steelMat = new THREE.MeshStandardMaterial({ color: 0x8c949c, metalness: 0.7, roughness: 0.45 });
  const posts = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.09, 0.11, HUB, 8), steelMat, NX * NZ * 2);
  const tubes = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.09, 0.09, (NZ - 1) * TABLE_DZ + TABLE_LEN, 8), steelMat, NX);
  posts.castShadow = tubes.castShadow = true;
  const dummy = new THREE.Object3D();
  for (let i = 0, p = 0; i < NX; i++) {
    for (let j = 0; j < NZ; j++) {
      for (const dz of [-2.9, 2.9]) {
        dummy.position.set(rowX(i), HUB / 2, Z_NEAR - j * TABLE_DZ + dz);
        dummy.rotation.set(0, 0, 0);
        dummy.updateMatrix();
        posts.setMatrixAt(p++, dummy.matrix);
      }
    }
    dummy.position.set(rowX(i), HUB - 0.1, (Z_NEAR + Z_FAR) / 2);
    dummy.rotation.set(Math.PI / 2, 0, 0);
    dummy.updateMatrix();
    tubes.setMatrixAt(i, dummy.matrix);
  }
  scene.add(posts, tubes);

  const angle = new Float32Array(NX);   // current tracker angle per row (rad); negative = facing +x (east)
  function writePanels() {
    for (let i = 0, k = 0; i < NX; i++) {
      for (let j = 0; j < NZ; j++, k++) {
        dummy.position.set(rowX(i), HUB, Z_NEAR - j * TABLE_DZ);
        dummy.rotation.set(0, 0, angle[i]);
        dummy.updateMatrix();
        panels.setMatrixAt(k, dummy.matrix);
      }
    }
    panels.instanceMatrix.needsUpdate = true;
  }
  writePanels();

  /* ---- MV station, cables, energy pulses ---- */
  const Z_COLLECTOR = Z_NEAR + 6;
  const STATION_X = -X0 + 9;
  const station = new THREE.Group();
  const house = new THREE.Mesh(new THREE.BoxGeometry(4.2, 2.8, 2.6), new THREE.MeshStandardMaterial({ color: 0xd7dce1, roughness: 0.6 }));
  house.position.y = 1.4;
  const roof = new THREE.Mesh(new THREE.BoxGeometry(4.5, 0.18, 2.9), new THREE.MeshStandardMaterial({ color: 0x5b6470, roughness: 0.5 }));
  roof.position.y = 2.9;
  const trafo = new THREE.Mesh(new THREE.BoxGeometry(1.9, 2, 1.7), new THREE.MeshStandardMaterial({ color: 0x6f7c88, metalness: 0.4, roughness: 0.5 }));
  trafo.position.set(3.4, 1, 0);
  const led = new THREE.Mesh(new THREE.SphereGeometry(0.14, 12, 8), new THREE.MeshBasicMaterial({ color: 0x3dff9a, toneMapped: false }));
  led.position.set(-1.4, 2.25, 1.32);
  for (const m of [house, roof, trafo]) m.castShadow = m.receiveShadow = true;
  station.add(house, roof, trafo, led);
  station.position.set(STATION_X, 0, Z_COLLECTOR);
  scene.add(station);

  // Meteo mast next to the station
  const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 4, 6), steelMat);
  mast.position.set(STATION_X - 4.5, 2, Z_COLLECTOR - 3);
  const pyrano = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.08, 0.5), frameMat);
  pyrano.position.set(STATION_X - 4.5, 4, Z_COLLECTOR - 3);
  mast.castShadow = true;
  scene.add(mast, pyrano);

  const cableMat = new THREE.LineBasicMaterial({ color: 0x46e0ff, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending });
  const cableX = (i) => rowX(i) + PANEL_W / 2 + 0.9;
  const cablePts = [];
  for (let i = 0; i < NX; i++) cablePts.push(cableX(i), 0.06, Z_FAR - 4, cableX(i), 0.06, Z_COLLECTOR);
  cablePts.push(cableX(0), 0.06, Z_COLLECTOR, STATION_X - 2.1, 0.06, Z_COLLECTOR);
  const cableGeo = new THREE.BufferGeometry();
  cableGeo.setAttribute('position', new THREE.Float32BufferAttribute(cablePts, 3));
  scene.add(new THREE.LineSegments(cableGeo, cableMat));

  const K = 4, M = 22;
  const pulseCount = NX * K + M;
  const pulsePos = new Float32Array(pulseCount * 3);
  const pulsePhase = new Float32Array(pulseCount).map(() => Math.random());
  const pulseGeo = new THREE.BufferGeometry();
  pulseGeo.setAttribute('position', new THREE.BufferAttribute(pulsePos, 3));
  const pulseMat = new THREE.PointsMaterial({
    map: radialTexture([[0, 'rgba(255,255,255,1)'], [0.3, 'rgba(120,235,255,0.9)'], [1, 'rgba(60,200,255,0)']]),
    color: 0x7fe9ff, size: 1.5, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending,
  });
  const pulses = new THREE.Points(pulseGeo, pulseMat);
  pulses.frustumCulled = false;
  scene.add(pulses);

  function updatePulses(dt, power) {
    const speed = 0.16 + 0.22 * power;
    for (let n = 0; n < pulseCount; n++) {
      pulsePhase[n] = (pulsePhase[n] + dt * (n < NX * K ? speed : speed * 0.8)) % 1;
      const p = pulsePhase[n];
      if (n < NX * K) pulsePos.set([cableX(Math.floor(n / K)), 0.25, lerp(Z_FAR - 4, Z_COLLECTOR, p)], n * 3);
      else pulsePos.set([lerp(cableX(0), STATION_X - 2.1, p), 0.25, Z_COLLECTOR], n * 3);
    }
    pulseGeo.attributes.position.needsUpdate = true;
  }

  /* ---- Camera path through the plant, keyed to page scroll ---- */
  // Each stop roughly matches a section of the page.
  const aisle = rowX(Math.floor(NX / 2) + 1) + ROW_DX / 2;
  const STOPS = [
    { p: 0.00, pos: [small ? 4 : 0, small ? 14 : 11, small ? 44 : 34], look: [small ? 4 : 2, 3.2, -28] },  // hero
    { p: 0.13, pos: [-16, 5, 16], look: [-4, 2, -24] },                                                    // about
    { p: 0.30, pos: [aisle, 3.6, -2], look: [aisle + 6, 1.6, -42] },                                       // experience: down a row aisle
    { p: 0.47, pos: [STATION_X - 15, 6.5, Z_COLLECTOR + 15], look: [STATION_X, 1.6, Z_COLLECTOR] },         // scada: the MV station
    { p: 0.64, pos: [28, 48, 46], look: [0, 0, -30] },                                                     // ppc: overview
    { p: 0.82, pos: [-42, 16, 30], look: [0, 2, -40] },                                                    // projects
    { p: 1.00, pos: [0, 15, 74], look: [0, 6, -80] },                                                      // contact: sunset
  ];
  const posCurve = new THREE.CatmullRomCurve3(STOPS.map((s) => new THREE.Vector3(...s.pos)), false, 'centripetal');
  const lookCurve = new THREE.CatmullRomCurve3(STOPS.map((s) => new THREE.Vector3(...s.look)), false, 'centripetal');
  function curveParam(p) {
    let i = 0;
    while (i < STOPS.length - 2 && p > STOPS[i + 1].p) i++;
    const local = clamp((p - STOPS[i].p) / (STOPS[i + 1].p - STOPS[i].p), 0, 1);
    return (i + smooth(0, 1, local)) / (STOPS.length - 1);
  }
  // Sun across the day: morning in the hero, high at midday, setting at the contact section.
  const sunElev = (p) => (p < 0.5 ? lerp(0.15, 0.44, smooth(0, 0.5, p)) : lerp(0.44, 0.012, smooth(0.5, 1, p)));
  const sunAz = (p) => lerp(small ? 0.12 : 0.24, -0.42, smooth(0.02, 1, p));

  const camFrom = new THREE.Vector3(10, 34, 78);
  const lookFrom = new THREE.Vector3(0, 8, -40);
  const pathPos = new THREE.Vector3(), pathLook = new THREE.Vector3();
  const camPos = new THREE.Vector3(), camLook = new THREE.Vector3();
  let scrollP = 0, scrollPSmooth = 0;
  function readScroll() {
    const max = document.documentElement.scrollHeight - innerHeight;
    scrollP = max > 0 ? clamp(scrollY / max, 0, 1) : 0;
  }
  addEventListener('scroll', readScroll, { passive: true });
  readScroll();
  scrollPSmooth = scrollP;

  /* ---- Input ---- */
  const mouse = { x: 0, y: 0, tx: 0, ty: 0, moved: false };
  addEventListener('pointermove', (e) => {
    if (e.pointerType === 'touch') return;
    mouse.tx = (e.clientX / innerWidth) * 2 - 1;
    mouse.ty = (e.clientY / innerHeight) * 2 - 1;
    mouse.moved = true;
  }, { passive: true });

  addEventListener('resize', () => {
    camera.aspect = innerWidth / innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(innerWidth, innerHeight, false);
    readScroll();
  });

  /* ---- Hero SCADA card ---- */
  const tele = {
    irr: $('t-irr'), p: $('t-p'), ang: $('t-ang'), status: $('hmi-status'),
    hmi: document.querySelector('.hmi'), spark: $('t-spark'), samples: [], lastUi: 0, lastSample: 0,
  };
  const P_RATED = 130; // MWp

  /* ---- Loop ---- */
  const sunDir = new THREE.Vector3();
  const sunCol = new THREE.Color();
  const warm = C('#ff8a4c'), white = C('#fff3df');
  let lastEnv = { e: -9, az: 99, at: -1 };
  let t = reduceMotion ? 60 : 0;
  const clock = new THREE.Clock();
  let firstFrame = true;

  renderer.setAnimationLoop(() => {
    const dt = Math.min(clock.getDelta(), 0.05);
    t += dt;

    // Inertia for scroll and mouse
    scrollPSmooth += (scrollP - scrollPSmooth) * (reduceMotion ? 1 : 1 - Math.exp(-dt * 4));
    const p = scrollPSmooth;
    const heroW = 1 - smooth(0, 0.08, p);   // mouse steers the sun only in the hero

    if (!mouse.moved && (coarse || reduceMotion)) mouse.tx = reduceMotion ? 0 : Math.sin(t * 0.18) * 0.55;
    const ms = 1 - Math.exp(-dt * 2.5);
    mouse.x += (mouse.tx - mouse.x) * ms;
    mouse.y += (mouse.ty - mouse.y) * ms;

    // Sun: rises on load, then follows the scroll through the day
    const intro = easeInOut(clamp((t - 0.4) / 5.2, 0, 1));
    const elev = lerp(-0.07, sunElev(p), intro);
    const az = sunAz(p) + mouse.x * 0.5 * heroW;
    sunDir.set(Math.sin(az) * Math.cos(elev), Math.sin(elev), -Math.cos(az) * Math.cos(elev));

    skyAt(elev);
    skyUniforms.uSunDir.value.copy(sunDir);
    skyUniforms.uGlow.value = smooth(-0.1, 0.05, elev) * (1 - 0.65 * smooth(0.15, 0.42, elev));
    scene.fog.color.copy(hor);
    ridgeNear.material.color.copy(hor).multiplyScalar(0.42).lerp(top, 0.18);
    ridgeFar.material.color.copy(hor).multiplyScalar(0.62).lerp(top, 0.25);
    starMat.opacity = 1 - smooth(-0.05, 0.06, elev);

    sunCore.position.copy(camera.position).addScaledVector(sunDir, 1600);
    sunHalo.position.copy(sunCore.position);
    sunHalo.material.opacity = (0.35 + 0.5 * smooth(-0.08, 0.1, elev)) * (1 - 0.5 * smooth(0.2, 0.44, elev));

    sunCol.lerpColors(warm, white, smooth(0.04, 0.32, elev));
    sunLight.color.copy(sunCol);
    sunLight.intensity = 3.6 * smooth(-0.02, 0.15, elev);
    sunLight.position.copy(sunLight.target.position).addScaledVector(sunDir, 220);
    hemi.color.copy(top);
    hemi.intensity = 0.2 + 0.9 * smooth(-0.07, 0.3, elev);

    if ((Math.abs(elev - lastEnv.e) > 0.015 || Math.abs(az - lastEnv.az) > 0.06) && (t - lastEnv.at > 0.2 || firstFrame)) {
      bakeEnv();
      lastEnv = { e: elev, az, at: t };
    }

    // Trackers: stowed flat at night, then each row wakes up and follows the sun.
    const ideal = clamp(-Math.atan2(sunDir.x, Math.max(sunDir.y, 0.02)), -MAX_TILT, MAX_TILT);
    const k = 1 - Math.exp(-dt * 1.4);
    let gain = 0, mean = 0;
    for (let i = 0; i < NX; i++) {
      const awake = reduceMotion || t > 1.6 + i * 0.12;
      const target = awake ? ideal : 0;
      angle[i] = reduceMotion && firstFrame ? target : angle[i] + (target - angle[i]) * k;
      gain += Math.max(Math.cos(angle[i] - ideal), 0);
      mean += angle[i];
    }
    gain /= NX; mean /= NX;
    writePanels();

    // Simulated plant output
    const irr = 950 * Math.pow(smooth(-0.01, 0.3, elev), 0.6) * (1 + Math.sin(t * 1.7) * 0.006);
    const power = P_RATED * (irr / 1000) * 0.86 * gain;
    const pFrac = clamp(power / 85, 0, 1);
    updatePulses(reduceMotion ? 0 : dt, pFrac);
    pulseMat.opacity = 0.95 * pFrac;
    cableMat.opacity = 0.22 * pFrac;
    led.material.color.setHex(pFrac > 0.05 ? (Math.sin(t * 6) > 0 ? 0x3dff9a : 0x0f5a35) : 0xffb547);
    if (p < 0.12) updateTelemetry(irr, power, mean);

    // Camera: fly-in on load, then along the path; small parallax with the mouse.
    const u = curveParam(p);
    posCurve.getPoint(u, pathPos);
    lookCurve.getPoint(u, pathLook);
    const ci = easeOut(clamp(t / 5.8, 0, 1));
    camPos.lerpVectors(camFrom, pathPos, ci);
    camLook.lerpVectors(lookFrom, pathLook, ci);
    camPos.x += mouse.x * (1 + 1.4 * heroW);
    camPos.y += -mouse.y * (0.6 + 0.6 * heroW);
    camera.position.copy(camPos);
    camera.lookAt(camLook);
    sky.position.copy(camera.position);
    stars.position.copy(camera.position);

    renderer.render(scene, camera);
    if (firstFrame) { firstFrame = false; announceReady(); }
  });

  function updateTelemetry(irr, power, meanAngle) {
    if (t - tele.lastSample > 0.25) {
      tele.lastSample = t;
      tele.samples.push(power);
      if (tele.samples.length > 48) tele.samples.shift();
      tele.spark.setAttribute('points', tele.samples
        .map((v, i) => `${(i / 47) * 200},${38 - clamp(v / 110, 0, 1) * 34}`).join(' '));
    }
    if (t - tele.lastUi < 0.1) return;
    tele.lastUi = t;
    tele.irr.textContent = Math.round(irr);
    tele.p.textContent = power.toFixed(1);
    const deg = Math.round(THREE.MathUtils.radToDeg(-meanAngle));
    tele.ang.textContent = (deg > 0 ? 'E ' : deg < 0 ? 'W ' : '') + Math.abs(deg);
    const state = irr < 15 ? 'standby' : t < 7.5 && !reduceMotion ? 'ramp' : 'online';
    if (tele.hmi.dataset.state !== state) {
      tele.hmi.dataset.state = state;
      tele.status.textContent = { standby: 'STANDBY', ramp: 'RAMP-UP', online: 'ONLINE' }[state];
    }
  }
}

/* ------------------------------------------------------------- Helpers -- */

function radialTexture(stops, size = 128) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d');
  const grad = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  for (const [o, col] of stops) grad.addColorStop(o, col);
  g.fillStyle = grad;
  g.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// Two modules across (2P), monocrystalline cells with silver gaps.
function cellTexture(renderer) {
  const W = 256, H = 776, COLS = 12, ROWS = 36;
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const g = c.getContext('2d');
  g.fillStyle = '#c9ced4';
  g.fillRect(0, 0, W, H);
  const cw = W / COLS, ch = H / ROWS;
  for (let i = 0; i < COLS; i++) {
    for (let j = 0; j < ROWS; j++) {
      const gapX = i % 6 === 0 ? 3 : 1.2;
      const gapY = j % 12 === 0 ? 3 : 1.2;
      const x = i * cw + gapX, y = j * ch + gapY, w = cw - gapX - 1, h = ch - gapY - 1;
      const grad = g.createLinearGradient(x, y, x + w, y + h);
      grad.addColorStop(0, '#16295a');
      grad.addColorStop(1, '#0a1534');
      g.fillStyle = grad;
      g.fillRect(x, y, w, h);
      g.fillStyle = 'rgba(160,180,215,0.18)';
      g.fillRect(x + w * 0.33, y, 0.8, h);
      g.fillRect(x + w * 0.66, y, 0.8, h);
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = renderer.capabilities.getMaxAnisotropy();
  return tex;
}

function noiseTexture() {
  const S = 128;
  const c = document.createElement('canvas');
  c.width = c.height = S;
  const g = c.getContext('2d');
  const img = g.createImageData(S, S);
  for (let i = 0; i < S * S; i++) {
    const v = 150 + Math.random() * 105;
    img.data.set([v, v, v * 0.95, 255], i * 4);
  }
  g.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// A ring of low hills on the horizon, drawn as a flat silhouette.
function ridge(radius, height, freq, seed) {
  const N = 220, a0 = -Math.PI, a1 = Math.PI;
  const pos = [];
  const h = (a) => height * (0.45 + 0.3 * Math.sin(a * 3 * freq + seed) + 0.17 * Math.sin(a * 7.3 * freq + seed * 2.1) + 0.08 * Math.sin(a * 17 * freq + seed * 3.7));
  const pt = (ang, y) => [Math.sin(ang) * radius, y, -Math.cos(ang) * radius];
  for (let i = 0; i < N; i++) {
    const a = lerp(a0, a1, i / N), b = lerp(a0, a1, (i + 1) / N);
    pos.push(...pt(a, -2), ...pt(b, -2), ...pt(a, h(a)));
    pos.push(...pt(b, -2), ...pt(b, h(b)), ...pt(a, h(a)));
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  const mesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: 0x000000, fog: false, side: THREE.DoubleSide }));
  mesh.frustumCulled = false;
  return mesh;
}
